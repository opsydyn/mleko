use crate::{
    accent::Sweep,
    clock::Action,
    fit::{self, Fitted},
    ladder::{Ladder, Poles, saturate},
    score::{Patch, Wave},
    signal::Signal,
};
use std::f64::consts::{PI, TAU};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Voicing {
    Direct,
    Fitted,
    Evolution,
}

const OVERSAMPLE: usize = 4;
const TAPS: usize = 63;
const WINDOW: usize = TAPS.next_power_of_two();

#[derive(Clone)]
struct Decimator<S> {
    taps: [f64; TAPS],
    history: [S; 2 * WINDOW],
    write: usize,
}

impl<S: Signal> Decimator<S> {
    fn new() -> Self {
        // Blackman-windowed sinc. Keep the nonlinear output at 4x until here.
        let mut taps = [0.0; TAPS];
        let center = (TAPS - 1) as f64 / 2.0;
        let fc = 0.43 / OVERSAMPLE as f64;
        for (i, t) in taps.iter_mut().enumerate() {
            let x = PI * (i as f64 - center);
            let window = 0.42 + 0.5 * (x / center).cos() + 0.08 * (2.0 * x / center).cos();
            *t = window
                * if x == 0.0 {
                    2.0 * fc
                } else {
                    (2.0 * x * fc).sin() / x
                };
        }
        let sum: f64 = taps.iter().sum();
        Self {
            taps: taps.map(|v| v / sum),
            history: [S::splat(0.); 2 * WINDOW],
            write: 0,
        }
    }

    fn downsample(&mut self, block: [S; OVERSAMPLE]) -> S {
        // Aligned four-sample writes never straddle the ring. Mirroring
        // gives one contiguous window in the original accumulation order.
        let w = self.write;
        self.history[w..w + OVERSAMPLE].copy_from_slice(&block);
        self.history[w + WINDOW..w + WINDOW + OVERSAMPLE].copy_from_slice(&block);
        self.write = (w + OVERSAMPLE) & (WINDOW - 1);
        let end = WINDOW + self.write;
        let history = &self.history[end - TAPS..end];
        let mut result = S::splat(0.);
        for i in 0..TAPS / 2 {
            result = result + (history[i] + history[TAPS - 1 - i]) * self.taps[i];
        }
        result + history[TAPS / 2] * self.taps[TAPS / 2]
    }
}

// Polynomial correction either side of a discontinuity.
fn blep(phase: f64, dt: f64) -> f64 {
    if phase < dt {
        -(phase / dt - 1.0).powi(2)
    } else if phase > 1.0 - dt {
        ((phase - 1.0) / dt + 1.0).powi(2)
    } else {
        0.0
    }
}

pub(crate) struct Oscillator {
    phase: f64,
    wave: Wave,
}
impl Oscillator {
    pub fn new(wave: Wave) -> Self {
        Self { phase: 0., wave }
    }

    pub fn generate(&mut self, frame: &Excitation) -> [f64; OVERSAMPLE] {
        std::array::from_fn(|i| self.step(frame.dt + i as f64 * frame.dt_step) * frame.input_gain)
    }

    fn step(&mut self, dt: f64) -> f64 {
        let t = self.phase;
        // One turn at most at every supported pitch and sample rate.
        let wrap = |p: f64| if p >= 1. { p - 1. } else { p };
        self.phase = wrap(t + dt);
        match self.wave {
            Wave::Saw => 2.0 * t - 1.0 - blep(t, dt),
            Wave::Square => {
                // Offset comparator and slight ramp feed-through, zero mean.
                let width = 0.46;
                let pulse = if t < width { 2.0 } else { 0.0 };
                0.77 * (pulse - 2.0 * width + blep(t, dt) - blep(wrap(t + 1.0 - width), dt))
                    + 0.11 * (2.0 * t - 1.0 - blep(t, dt))
            }
        }
    }
}

struct Rates {
    glide: f64,
    volume: f64,
    delay: u32,
    attack_step: f64,
    hold: u32,
    release_step: f64,
    decay: f64,
    short: f64,
    vca_accent: f64,
    filter_attack: f64,
    dc: f64,
}

impl Rates {
    fn new(rate: f64, patch: Patch) -> Self {
        let decay = |ms: f64| (-1000.0 / (ms * rate)).exp();
        Self {
            glide: 1.0 - decay(22.), // 100k DAC into 220 nF on pitch CV
            volume: decay(1150.),
            delay: (rate * 0.004).round() as u32,
            attack_step: 1.0 / (rate * 0.003),
            hold: (rate * 0.008).round() as u32,
            release_step: 1.0 / (rate * 0.008),
            decay: decay(patch.decay_ms.into()),
            short: decay(60.),
            vca_accent: 1.0 - decay(1.55),
            filter_attack: 1.0 - decay(0.8),
            dc: 1.0 - (-TAU * 25.0 / rate).exp(),
        }
    }
}

/// Instantaneous panel settings. The decay coefficient is per output frame.
#[derive(Clone, Copy)]
pub(crate) struct Settings {
    pub cutoff: f64,
    pub resonance: f64,
    pub env_mod: f64,
    pub decay: f64,
    pub accent: f64,
}

pub(crate) trait Filter<S: Signal = f64> {
    const RETURN: f64;
    fn new(rate: f64) -> Self;
    fn tune(&mut self, poles: Poles, resonance: f64);
    fn process(&mut self, x: S) -> S;
}

/// Shared once per output sample, before either waveform or filter is chosen.
#[derive(Clone, Copy)]
pub(crate) struct Excitation {
    dt: f64,
    dt_step: f64,
    input_gain: f64,
    amp: f64,
    drive: f64,
    poles: Poles,
    #[cfg(feature = "player")]
    sweep_level: f64,
    resonance: f64,
    dc_rate: f64,
}

pub(crate) struct Source {
    voicing: Voicing,
    patch: Patch,
    rates: Rates,
    subrate: f64,
    pitch: f64,
    previous_pitch: f64,
    previous_dt: f64,
    target: f64,
    gate: bool,
    accented: bool,
    main: f64,
    volume: f64,
    env: f64,
    boost: f64,
    sweep: Sweep,
    sweep_level: f64,
    delay: u32,
    hold: u32,
    amp: f64,
    cutoff: f64,
    increment: f64,
    resonance_step: f64,
    env_step: f64,
    decay_ratio: f64,
    accent_step: f64,
}

impl Source {
    pub fn new(rate: u32, patch: Patch) -> Self {
        let subrate = rate as f64 * OVERSAMPLE as f64;
        Self {
            patch,
            voicing: Voicing::Direct,
            rates: Rates::new(rate.into(), patch),
            subrate,
            pitch: 38.0,
            previous_pitch: -1.,
            previous_dt: 0.,
            target: 38.0,
            gate: false,
            accented: false,
            main: 0.,
            volume: 0.,
            env: 0.,
            boost: 0.,
            sweep: Sweep::new(rate.into()),
            sweep_level: 0.,
            delay: 0,
            hold: 0,
            amp: 0.,
            cutoff: 100.0,
            increment: 1.0,
            resonance_step: 0.,
            env_step: 0.,
            decay_ratio: 1.,
            accent_step: 0.,
        }
    }

    pub fn fitted(rate: u32, patch: Patch) -> Self {
        let mut source = Self::new(rate, patch);
        source.voicing = Voicing::Fitted;
        source.rates.short = (-1000. / (74. * rate as f64)).exp();
        source.rates.volume = (-1000. / (1440. * rate as f64)).exp();
        source
    }

    pub fn apply(&mut self, action: Action) {
        match action {
            Action::Sweep { from, to, frames } => {
                let n = frames as f64;
                self.cutoff = from.cutoff_hz.into();
                self.increment = (to.cutoff_hz as f64 / self.cutoff).powf(1. / n);
                self.patch.resonance = from.resonance;
                self.patch.env_mod = from.env_mod;
                self.patch.accent = from.accent;
                self.resonance_step = (to.resonance - from.resonance) / n;
                self.env_step = (to.env_mod - from.env_mod) / n;
                let rate = self.subrate / OVERSAMPLE as f64;
                let coefficient = |ms: u16| (-1000. / (f64::from(ms) * rate)).exp();
                self.rates.decay = coefficient(from.decay_ms);
                // Interpolate the loss per sample geometrically. Carrying the
                // ratio avoids a transcendental in the sample loop.
                self.decay_ratio = if from.decay_ms == to.decay_ms {
                    1.
                } else {
                    ((1. - coefficient(to.decay_ms)) / (1. - self.rates.decay)).powf(1. / n)
                };
                self.accent_step = (to.accent - from.accent) / n;
            }
            Action::Note {
                pitch,
                accent,
                legato,
            } => {
                self.target = pitch.into();
                self.accented = accent;
                self.gate = true;
                if !legato {
                    self.pitch = self.target;
                    self.delay = self.rates.delay;
                    self.hold = self.rates.hold;
                    self.main = 1.0;
                    self.volume = 1.0;
                }
            }
            Action::Release => self.gate = false,
        }
    }

    pub(crate) fn settings(&self) -> Settings {
        Settings {
            cutoff: self.cutoff,
            resonance: self.patch.resonance,
            env_mod: self.patch.env_mod,
            decay: self.rates.decay,
            accent: self.patch.accent,
        }
    }

    fn envelopes(&mut self, p: Settings) -> f64 {
        let r = &self.rates;
        self.pitch += r.glide * (self.target - self.pitch);
        self.env += r.filter_attack * (self.main - self.env);
        self.main *= if self.accented { r.short } else { p.decay };
        self.volume *= r.volume;
        // Avoid subnormal tails across long runs of rests or tied steps.
        if self.main < 1e-20 {
            self.main = 0.;
        }
        if self.env < 1e-20 {
            self.env = 0.;
        }
        if self.volume < 1e-20 {
            self.volume = 0.;
        }

        // One envelope feeds two different RC paths. Between accents the
        // sweep capacitor discharges slowly, including while the gate is low.
        let (hit, send) = if !self.accented {
            (0., 0.)
        } else if self.voicing != Voicing::Direct {
            if self.voicing == Voicing::Evolution {
                fit::coupled_accent(p.accent, self.env)
            } else {
                fit::accent(p.accent, self.env)
            }
        } else {
            let hit = self.env * p.accent;
            (hit, hit)
        };
        self.boost += r.vca_accent * (hit - self.boost);
        if self.boost < 1e-20 {
            self.boost = 0.;
        }
        let sweep = self.sweep.advance(send, p.resonance);
        if self.voicing == Voicing::Evolution || cfg!(feature = "player") {
            // Whittle describes a second contribution to the VCA from
            // the resonance pot tap. Its state survives slides and gate-off.
            self.sweep_level += r.vca_accent * (sweep - self.sweep_level);
            if self.sweep_level.abs() < 1e-20 {
                self.sweep_level = 0.;
            }
        }
        // Only the ordinary VCA path has this delay. The accent current
        // arrives via its own RC even before the delayed gate has opened.
        if self.gate || self.hold > 0 {
            if !self.gate {
                self.hold -= 1;
            }
            if self.delay > 0 {
                self.delay -= 1;
            } else {
                self.amp = (self.amp + r.attack_step).min(1.);
            }
        } else {
            self.amp = (self.amp - r.release_step).max(0.);
        }
        let octaves = if self.voicing != Voicing::Direct {
            fit::octaves(p.env_mod, self.env, sweep)
        } else {
            (0.25 + 4.6 * p.env_mod) * self.env + 7.4 * sweep
        };
        let hz = p.cutoff * octaves.exp2();
        self.cutoff *= self.increment;
        hz.min(if self.voicing != Voicing::Direct {
            15500.
        } else {
            10000.
        })
    }

    pub fn advance(&mut self, settings: Settings) -> Excitation {
        let pitch_start = self.pitch;
        let hz = self.envelopes(settings);
        let (hz, gain) = if self.voicing != Voicing::Direct {
            fit::response(settings.resonance, hz)
        } else {
            (hz, 1.)
        };
        self.patch.resonance += self.resonance_step;
        self.patch.env_mod += self.env_step;
        if self.decay_ratio != 1. {
            self.rates.decay = 1. - (1. - self.rates.decay) * self.decay_ratio;
        }
        self.patch.accent += self.accent_step;
        let increment = |pitch: f64| 440.0 * ((pitch - 69.0) / 12.0).exp2() / self.subrate;
        // Adjacent glide frames share an endpoint. Reuse its exact value
        // without quantising pitch or changing the control voltage curve.
        let end = if self.pitch == self.previous_pitch {
            self.previous_dt
        } else {
            increment(self.pitch)
        };
        // Advance the 22 ms control voltage once. During a glide, integrate
        // frequency at the centre of each oversample instead of holding the
        // end-of-frame frequency over all four substeps.
        let coupled = self.voicing == Voicing::Evolution;
        let (dt, dt_step) = if coupled && self.pitch != pitch_start {
            let start = if pitch_start == self.previous_pitch {
                self.previous_dt
            } else {
                increment(pitch_start)
            };
            let step = (end - start) / OVERSAMPLE as f64;
            (start + 0.5 * step, step)
        } else {
            (end, 0.)
        };
        self.previous_dt = end;
        self.previous_pitch = self.pitch;
        let sweep = if coupled { 0.36 * self.sweep_level } else { 0. };
        Excitation {
            dt,
            dt_step,
            input_gain: 0.28 + 0.17 * self.patch.drive,
            amp: (0.72 * self.amp * self.volume + 0.74 * self.boost + sweep) * gain,
            drive: 1.1 + 3.9 * self.patch.drive,
            poles: Poles::new(hz, self.subrate),
            #[cfg(feature = "player")]
            sweep_level: self.sweep_level,
            resonance: settings.resonance,
            dc_rate: self.rates.dc,
        }
    }
}

#[derive(Clone)]
pub(crate) struct Output<F, S = f64> {
    ladder: F,
    post: Amplifier<S>,
}

impl<S: Signal, F: Filter<S>> Output<F, S> {
    pub fn new(rate: u32) -> Self {
        Self {
            ladder: F::new(rate as f64 * OVERSAMPLE as f64),
            post: Amplifier::new(),
        }
    }

    #[cfg(feature = "player")]
    pub fn reset(&mut self, rate: u32) {
        self.ladder = F::new(rate as f64 * OVERSAMPLE as f64);
        self.post.reset();
    }

    fn filter(&mut self, frame: &Excitation, mut block: [S; OVERSAMPLE]) -> [S; OVERSAMPLE] {
        self.ladder.tune(frame.poles, frame.resonance);
        for sample in &mut block {
            *sample = self.ladder.process(*sample);
        }
        block
    }

    pub fn render(&mut self, frame: &Excitation, block: [S; OVERSAMPLE]) -> S {
        let filtered = self.filter(frame, block);
        self.post.render(frame, filtered, F::RETURN * frame.amp)
    }

    /// Compare the same VCF samples through two VCA paths. The additional
    /// control current is a voicing choice, not a measured hardware ratio.
    #[cfg(feature = "player")]
    pub fn compare(
        &mut self,
        candidate: &mut Amplifier<S>,
        frame: &Excitation,
        block: [S; OVERSAMPLE],
    ) -> [S; 2] {
        let filtered = self.filter(frame, block);
        let linked = frame.amp + 0.38 * frame.sweep_level;
        [
            self.post.render(frame, filtered, F::RETURN * frame.amp),
            candidate.render(frame, filtered, F::RETURN * linked),
        ]
    }
}

#[derive(Clone)]
pub(crate) struct Amplifier<S> {
    fir: Decimator<S>,
    dc: S,
}

impl<S: Signal> Amplifier<S> {
    pub fn new() -> Self {
        Self {
            fir: Decimator::new(),
            dc: S::splat(0.),
        }
    }

    #[cfg(feature = "player")]
    pub fn reset(&mut self) {
        self.fir.history.fill(S::splat(0.));
        self.dc = S::splat(0.);
    }

    fn render(&mut self, frame: &Excitation, mut block: [S; OVERSAMPLE], level: f64) -> S {
        let gain = level * frame.drive;
        for sample in &mut block {
            *sample = saturate(*sample * gain) * 0.83;
        }
        let out = self.fir.downsample(block);
        self.dc = (self.dc + (out - self.dc) * frame.dc_rate)
            .map(|v| if v.abs() < 1e-20 { 0. } else { v });
        // DC removal can push asymmetric, heavily driven peaks above the
        // saturator ceiling. A unity-slope knee preserves headroom there.
        (out - self.dc).map(|ac| {
            let magnitude = ac.abs();
            if magnitude <= 0.82 {
                ac
            } else {
                (0.82 + 0.15 * saturate((magnitude - 0.82) / 0.15)).copysign(ac)
            }
        })
    }
}

enum Path {
    Direct(Output<Ladder>),
    Fitted(Output<Fitted<f64>>),
}

pub(crate) struct Voice {
    source: Source,
    osc: Oscillator,
    output: Path,
}

impl Voice {
    pub fn new(rate: u32, patch: Patch, voicing: Voicing) -> Self {
        let (source, output) = if voicing != Voicing::Direct {
            let mut source = Source::fitted(rate, patch);
            source.voicing = voicing;
            (source, Path::Fitted(Output::new(rate)))
        } else {
            (Source::new(rate, patch), Path::Direct(Output::new(rate)))
        };
        Self {
            source,
            osc: Oscillator::new(patch.wave),
            output,
        }
    }

    pub fn apply(&mut self, action: Action) {
        self.source.apply(action);
    }

    #[cfg(feature = "player")]
    pub(crate) fn settings(&self) -> Settings {
        self.source.settings()
    }

    pub fn sample(
        &mut self,
        motion: Option<&mut crate::motion::Track>,
        position: u64,
        lanes: Option<&mut crate::control::Controls>,
    ) -> f32 {
        let panel = self.source.settings();
        let settings = motion.map_or(panel, |m| m.advance(position, panel));
        let settings = lanes.map_or(settings, |lanes| lanes.advance(settings));
        let frame = self.source.advance(settings);
        let raw = self.osc.generate(&frame);
        let sample = match &mut self.output {
            Path::Direct(output) => output.render(&frame, raw),
            Path::Fitted(output) => output.render(&frame, raw),
        };
        sample as f32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mirrored_window_matches_the_shift_reference_across_wraps() {
        let mut fir = Decimator::<f64>::new();
        let mut old = [0.; TAPS];
        for i in 0..1000 {
            let block = std::array::from_fn(|j| ((i * 4 + j) as f64 * 0.13).sin());
            old.copy_within(OVERSAMPLE.., 0);
            old[TAPS - OVERSAMPLE..].copy_from_slice(&block);
            let mut reference = 0.;
            for j in 0..TAPS / 2 {
                reference += (old[j] + old[TAPS - 1 - j]) * fir.taps[j];
            }
            reference += old[TAPS / 2] * fir.taps[TAPS / 2];
            assert_eq!(fir.downsample(block).to_bits(), reference.to_bits());
        }
    }

    fn voice() -> Source {
        Source::new(
            48000,
            Patch {
                wave: Wave::Saw,
                resonance: 0.93,
                env_mod: 0.6,
                decay_ms: 240,
                accent: 1.,
                drive: 0.5,
            },
        )
    }

    #[test]
    fn bass_response_includes_the_return_and_final_dc_blocker() {
        // Ratios in dB relative to 128 Hz, calculated independently from
        // ADR 0006 times s/(s + 2*pi*25). The tap is after the output FIR.
        for (resonance, expected) in [
            (0., [-8.7969, -2.8179, 0., -0.5771]),
            (0.1, [-2.8807, -0.5595, 0., 0.0367]),
            (0.5, [-0.0845, -0.0850, 0., 0.1148]),
            (1., [-0.2956, -0.1266, 0., 0.0991]),
        ] {
            let mut source = voice();
            let mut frame = source.advance(source.settings());
            frame.poles = Poles::new(2500., source.subrate);
            frame.resonance = resonance;
            frame.drive = 1.;
            frame.amp = 1. / Ladder::<f64>::RETURN;
            let mut output = Output::<Ladder>::new(48000);
            let mut sum = [(0_f64, 0_f64); 4];
            for i in 0..96000 {
                let mut impulse = [0.; OVERSAMPLE];
                if i == 0 {
                    impulse[0] = 1e-6;
                }
                let sample = output.render(&frame, impulse);
                for (k, (real, imag)) in sum.iter_mut().enumerate() {
                    let phase = TAU * (32 << k) as f64 * i as f64 / 48000.;
                    let (sin, cos) = phase.sin_cos();
                    *real += sample * cos;
                    *imag -= sample * sin;
                }
            }
            let magnitude = sum.map(|(re, im)| re.hypot(im));
            let db = magnitude.map(|v| 20. * (v / magnitude[2]).log10());
            println!("resonance={resonance} dB relative to 128 Hz = {db:.4?}");
            for (level, target) in db.into_iter().zip(expected) {
                assert!((level - target).abs() < 0.015, "{level} vs {target}");
            }
        }
    }

    #[test]
    fn both_oscillators_track_pitch() {
        for wave in [Wave::Saw, Wave::Square] {
            for hz in [55., 220., 440., 1760.] {
                let mut osc = Oscillator { phase: 0., wave };
                let mut prev = 0.;
                let mut crossings = 0;
                for _ in 0..192000 {
                    let y = osc.step(hz / 192000.);
                    if y >= 0. && prev < 0. {
                        crossings += 1;
                    }
                    prev = y;
                }
                assert!((crossings as f64 - hz).abs() <= 1.);
            }
        }
    }

    #[test]
    fn accent_shortens_decay_and_remembers_recent_hits() {
        let mut soft = voice();
        let mut hard = voice();
        let hit = Action::Note {
            pitch: 38,
            accent: true,
            legato: false,
        };
        soft.apply(Action::Note {
            pitch: 38,
            accent: false,
            legato: false,
        });
        hard.apply(hit);
        let mut initial = 0.;
        for _ in 0..480 {
            initial = hard.envelopes(hard.settings());
            soft.envelopes(soft.settings());
        }
        assert!(hard.boost > 0.7 && soft.boost == 0.);
        for _ in 480..2880 {
            hard.envelopes(hard.settings());
            soft.envelopes(soft.settings());
        }
        assert!((hard.main - (-1.0_f64).exp()).abs() < 1e-9);
        assert!((soft.main - (-0.25_f64).exp()).abs() < 1e-9);
        hard.apply(Action::Release);
        for _ in 0..1920 {
            hard.envelopes(hard.settings());
        }
        assert!(hard.amp < 0.001);
        hard.apply(hit);
        let mut repeated = 0.;
        for _ in 0..480 {
            repeated = hard.envelopes(hard.settings());
        }
        assert!(repeated > initial);
    }

    #[test]
    fn fitted_accent_memory_across_tempos() {
        // Divide by an otherwise identical path with only the Accent
        // knob down. Both paths use the same short main envelope. This
        // isolates the sweep contribution to log cutoff before the ladder.
        for rate in [44100, 48000, 96000] {
            let mut previous = 0.;
            for bpm in [100, 120, 142, 180] {
                for resonance in [0., 0.5, 0.94, 1.] {
                    let patch = Patch {
                        resonance,
                        env_mod: 0.,
                        accent: 1.,
                        ..voice().patch
                    };
                    let mut on = Source::fitted(rate, patch);
                    let mut off = Source::fitted(
                        rate,
                        Patch {
                            accent: 0.,
                            ..patch
                        },
                    );
                    let time = |step: u64| (step * 15 * u64::from(rate) + bpm / 2) / bpm;
                    let mut peaks = [0_f64; 3];
                    let mut at = 0;
                    for (i, peak) in peaks.iter_mut().enumerate() {
                        let note = Action::Note {
                            pitch: 38,
                            accent: true,
                            legato: false,
                        };
                        on.apply(note);
                        off.apply(note);
                        let frames = time(i as u64 + 1) - time(i as u64);
                        for tick in 0..frames {
                            if tick == frames * 7 / 12 {
                                on.apply(Action::Release);
                                off.apply(Action::Release);
                            }
                            let delta = (on.envelopes(on.settings())
                                / off.envelopes(off.settings()))
                            .log2();
                            if delta > *peak {
                                *peak = delta;
                                if i == 0 {
                                    at = tick + 1;
                                }
                            }
                        }
                    }
                    let first_ms = 1000. * at as f64 / f64::from(rate);
                    if rate == 48000 {
                        println!(
                            "bpm={bpm} resonance={resonance} first_ms={first_ms:.3} sweep_octaves={peaks:.4?}"
                        );
                    }
                    if resonance == 1. {
                        assert!(peaks[2] > peaks[1] && peaks[1] > peaks[0]);
                        assert!(peaks[2] > previous);
                        assert!(first_ms > 20.);
                        previous = peaks[2];
                    } else if resonance == 0. {
                        assert!(first_ms < 10.);
                    }
                }
            }
        }
    }

    #[test]
    fn evolution_integrates_glides_in_both_directions() {
        for rate in [44100, 48000, 96000] {
            for (from, to) in [(38u8, 50u8), (50, 38), (38, 62), (62, 38)] {
                let mut src = Source::fitted(rate, voice().patch);
                src.voicing = Voicing::Evolution;
                src.apply(Action::Note {
                    pitch: from,
                    accent: true,
                    legato: false,
                });
                for _ in 0..rate / 10 {
                    src.advance(src.settings());
                }
                let held = (src.main, src.volume, src.pitch);
                src.apply(Action::Note {
                    pitch: to,
                    accent: false,
                    legato: true,
                });
                assert_eq!(held, (src.main, src.volume, src.pitch));
                let (mut old, mut new, mut ideal) = (0., 0., 0.);
                for i in 0..rate * 60 / 1000 {
                    let x = src.advance(src.settings());
                    old += 440. * ((src.pitch - 69.) / 12.).exp2() / f64::from(rate);
                    for k in 0..OVERSAMPLE {
                        new += x.dt + k as f64 * x.dt_step;
                    }
                    // Independent quadrature of the continuous 22 ms voltage.
                    for k in 0..8 {
                        let t = (f64::from(i) + (f64::from(k) + 0.5) / 8.) / f64::from(rate);
                        let pitch =
                            f64::from(to) + (f64::from(from) - f64::from(to)) * (-t / 0.022).exp();
                        ideal += 440. * ((pitch - 69.) / 12.).exp2() / (8. * f64::from(rate));
                    }
                }
                let old_error = (old - ideal).abs();
                let error = (new - ideal).abs();
                println!(
                    "rate={rate} from={from} to={to} old_cycles={old_error:.10} new_cycles={error:.10}"
                );
                assert!(error < old_error * 0.001);
                assert!(src.main < held.0 && src.volume < held.1);
            }
        }
    }

    #[test]
    fn evolution_retains_sweep_between_hits_and_across_a_slide() {
        for rate in [44100, 48000, 96000] {
            let mut src = Source::fitted(
                rate,
                Patch {
                    resonance: 1.,
                    ..voice().patch
                },
            );
            src.voicing = Voicing::Evolution;
            let mut peaks = [0.0_f64; 3];
            for (i, peak) in peaks.iter_mut().enumerate() {
                src.apply(Action::Note {
                    pitch: 38,
                    accent: true,
                    legato: false,
                });
                let n = rate * 15 / 144;
                for frame in 0..n {
                    if i < 2 && frame == n * 7 / 12 {
                        src.apply(Action::Release);
                    }
                    src.advance(src.settings());
                    *peak = (*peak).max(src.sweep_level);
                }
            }
            assert!(peaks[0] < peaks[1] && peaks[1] < peaks[2]);
            let env = src.main;
            src.apply(Action::Note {
                pitch: 50,
                accent: false,
                legato: true,
            });
            for _ in 0..rate / 50 {
                src.advance(src.settings());
            }
            assert!(src.main < env && src.boost < 0.00001 && src.sweep_level > 0.01);
            let mut plain = Source::fitted(rate, src.patch);
            plain.voicing = Voicing::Evolution;
            plain.apply(Action::Note {
                pitch: 38,
                accent: false,
                legato: false,
            });
            for _ in 0..rate / 10 {
                plain.advance(plain.settings());
            }
            let held = plain.main;
            plain.apply(Action::Note {
                pitch: 50,
                accent: true,
                legato: true,
            });
            for _ in 0..rate / 50 {
                plain.advance(plain.settings());
            }
            assert!(plain.main < held && plain.boost > 0. && plain.sweep_level > 0.);
            if rate == 48000 {
                println!(
                    "144 BPM smoothed tap peaks={peaks:.6?} residual={:.6}",
                    src.sweep_level
                );
            }
        }
    }

    #[test]
    fn fitted_slide_preserves_envelopes_and_starts_from_current_pitch() {
        for rate in [44100, 48000, 96000] {
            let mut source = Source::fitted(rate, voice().patch);
            source.apply(Action::Note {
                pitch: 38,
                accent: true,
                legato: false,
            });
            for _ in 0..rate / 10 {
                source.envelopes(source.settings());
            }
            for pitch in [50, 26, 38] {
                let before = (source.main, source.volume, source.pitch);
                source.apply(Action::Note {
                    pitch,
                    accent: false,
                    legato: true,
                });
                assert_eq!(before, (source.main, source.volume, source.pitch));
                let n = rate * 60 / 1000;
                for _ in 0..n {
                    source.envelopes(source.settings());
                }
                let target = f64::from(pitch);
                let residual = (-0.060_f64 / 0.022).exp();
                assert!((source.pitch - target - (before.2 - target) * residual).abs() < 1e-9);
                assert!(source.main < before.0 && source.volume < before.1);
            }
        }
    }

    #[test]
    fn slide_uses_pitch_voltage_without_a_new_attack() {
        let mut v = voice();
        v.apply(Action::Note {
            pitch: 38,
            accent: false,
            legato: false,
        });
        for _ in 0..4800 {
            v.envelopes(v.settings());
        }
        let env = v.main;
        v.apply(Action::Note {
            pitch: 50,
            accent: false,
            legato: true,
        });
        assert_eq!(v.main, env);
        assert_eq!(v.pitch, 38.);
        for _ in 0..1056 {
            v.envelopes(v.settings());
        }
        assert!((v.pitch - (50. - 12. / std::f64::consts::E)).abs() < 1e-9);
        assert!(v.main < env);
    }

    #[test]
    fn ordinary_vca_opens_late_then_holds_and_releases_linearly() {
        let mut v = voice();
        v.apply(Action::Note {
            pitch: 38,
            accent: false,
            legato: false,
        });
        for _ in 0..192 {
            v.envelopes(v.settings());
        }
        assert_eq!(v.amp, 0.);
        for _ in 0..144 {
            v.envelopes(v.settings());
        }
        assert!((1. - v.amp).abs() < 1e-12);
        v.apply(Action::Release);
        for _ in 0..384 {
            v.envelopes(v.settings());
        }
        assert!((1. - v.amp).abs() < 1e-12);
        for _ in 0..192 {
            v.envelopes(v.settings());
        }
        assert!((0.5 - v.amp).abs() < 1e-12);
        for _ in 0..192 {
            v.envelopes(v.settings());
        }
        assert!(v.amp < 1e-12);
    }

    #[test]
    fn resonance_delays_the_accent_sweep_peak() {
        let peak = |resonance| {
            let mut v = voice();
            v.patch.resonance = resonance;
            v.patch.env_mod = 0.08;
            v.apply(Action::Note {
                pitch: 38,
                accent: true,
                legato: false,
            });
            (0..4800)
                .map(|i| (i, v.envelopes(v.settings())))
                .max_by(|a, b| a.1.total_cmp(&b.1))
                .unwrap()
                .0
        };
        assert!(peak(0.) < 480);
        assert!(peak(1.) > 1440);
    }

    #[test]
    fn controls_move_continuously_between_downbeats() {
        use crate::score::Panel;
        let mut v = voice();
        let from = Panel {
            cutoff_hz: 100,
            decay_ms: 100,
            resonance: 0.8,
            env_mod: 0.1,
            accent: 1.,
        };
        let to = Panel {
            cutoff_hz: 400,
            decay_ms: 400,
            resonance: 1.,
            env_mod: 0.9,
            accent: 0.2,
        };
        v.apply(Action::Sweep {
            from,
            to,
            frames: 48000,
        });
        for _ in 0..24000 {
            v.advance(v.settings());
        }
        assert!((v.cutoff - 200.).abs() < 1e-7);
        let ms = -1000. / (v.rates.decay.ln() * v.subrate / OVERSAMPLE as f64);
        assert!((ms - 200.).abs() < 0.1);
        assert!((v.patch.resonance - 0.9).abs() < 1e-9);
        assert!((v.patch.env_mod - 0.5).abs() < 1e-9);
        assert!((v.patch.accent - 0.6).abs() < 1e-9);
    }
}

#[cfg(all(test, feature = "player"))]
mod paired_tests {
    use super::*;
    use crate::clock::Plan;
    use crate::player::PRESSURE;
    use crate::score::Score;
    use crate::signal::Pair;

    #[test]
    fn paired_ladder_is_identical_to_two_independent_voices() {
        let score = Score::parse(PRESSURE).unwrap();
        let plan = Plan::new(&score, 1, 48000).unwrap();
        let mut source = Source::new(48000, plan.patch);
        let mut saw = Oscillator::new(Wave::Saw);
        let mut pulse = Oscillator::new(Wave::Square);
        let mut mono = [Output::<Ladder>::new(48000), Output::<Ladder>::new(48000)];
        let mut pair = Output::<Ladder<Pair>, Pair>::new(48000);
        let mut events = plan.events().iter().peekable();
        for i in 0..100_000 {
            while let Some(event) = events.next_if(|e| e.frame == i) {
                source.apply(event.action);
            }
            let mut p = source.settings();
            p.resonance = if i % 400 < 180 { 1. } else { 0. };
            p.cutoff = if i % 251 < 100 { 40. } else { 6000. };
            let frame = source.advance(p);
            let raw = [saw.generate(&frame), pulse.generate(&frame)];
            let packed = std::array::from_fn(|j| Pair([raw[0][j], raw[1][j]]));
            let actual = pair.render(&frame, packed);
            for lane in 0..2 {
                let expected = mono[lane].render(&frame, raw[lane]);
                assert_eq!(expected.to_bits(), actual.0[lane].to_bits());
            }
        }
    }
}
