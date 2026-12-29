//! The four Pressure auditions share one event cursor and one set of panel moves.
//! No file reads, allocation or rebuilding an event list on the audio path.
mod grid;
mod loop_cache;
use loop_cache::LoopCache;
mod previous;
mod solo;
pub use solo::Solo;
mod take;
use take::Take;
pub use take::{CAPACITY, Mode, Move};
#[cfg(target_arch = "wasm32")]
mod wasm;

use crate::{
    clock::{Action, BAR, Plan},
    control::{self, Lane, Ramp},
    fit::Fitted,
    ladder::Ladder,
    score::{Error, Patch, Score, Wave},
    signal::Pair,
    voice::{Amplifier, Excitation, Oscillator, Output, Settings, Source},
};
use previous::Previous;

pub const RATE: u32 = 48_000;
pub const PRESSURE: &str = include_str!("../../compositions/ap-001/pressure.json");
const FADE: u32 = RATE / 200;
const SWITCH: u32 = RATE * 8 / 1000;

// Order for saw, then square: original, revised, sweep-linked. Measured on the unedited
// performance with tools/pressure_ab.py. No compressor on manual changes.
const TRIM_DB: [f64; 6] = [-4.623, -0.641, -0.831, -5.159, -1.950, -2.156];

// Pick the comparison once at startup. Keep only two ladders running, with
// independent envelope state when comparing two different articulations.
struct Earlier {
    filter: Output<Previous<Pair>, Pair>,
    linked: Amplifier<Pair>,
}

struct Calibration {
    source: Source,
    output: Output<Fitted<Pair>, Pair>,
    trim: [f32; 2],
    cache: Option<LoopCache>,
}

enum Comparison {
    Earlier(Box<Earlier>),
    Fitted(Box<Calibration>),
}

struct Voices {
    saw: Oscillator,
    square: Oscillator,
    direct: Output<Ladder<Pair>, Pair>,
    comparison: Comparison,
}

impl Voices {
    fn new(patch: Patch, fitted: bool) -> Self {
        let comparison = if fitted {
            Comparison::Fitted(Box::new(Calibration {
                source: Source::fitted(RATE, patch),
                cache: None,
                output: Output::new(RATE),
                trim: [-1.471, -2.269].map(|db| 10_f64.powf(db / 20.) as f32),
            }))
        } else {
            Comparison::Earlier(Box::new(Earlier {
                filter: Output::new(RATE),
                linked: Amplifier::new(),
            }))
        };
        Self {
            saw: Oscillator::new(Wave::Saw),
            square: Oscillator::new(Wave::Square),
            direct: Output::new(RATE),
            comparison,
        }
    }

    fn reset(&mut self, patch: Patch, origin: Option<u32>) {
        self.saw = Oscillator::new(Wave::Saw);
        self.square = Oscillator::new(Wave::Square);
        self.direct.reset(RATE);
        match &mut self.comparison {
            Comparison::Earlier(v) => {
                v.filter.reset(RATE);
                v.linked.reset();
            }
            Comparison::Fitted(v) => {
                v.source = Source::fitted(RATE, patch);
                v.output.reset(RATE);
                if let Some(cache) = &mut v.cache {
                    cache.begin(origin);
                }
            }
        }
    }

    fn render(
        &mut self,
        frame: &Excitation,
        p: Settings,
        mix: f32,
        trim: &[f32; 6],
        pair: bool,
    ) -> [f32; 4] {
        let saw = self.saw.generate(frame);
        let square = self.square.generate(frame);
        let raw = std::array::from_fn(|i| Pair([saw[i], square[i]]));
        let earlier = match &mut self.comparison {
            Comparison::Fitted(v) => {
                let fitted = v.source.advance(p);
                let [a, b, c, d] = if let Some(cache) = &mut v.cache
                    && cache.active(pair)
                {
                    cache.render(&mut self.direct, &mut v.output, p, frame, &fitted, raw)
                } else {
                    loop_cache::process(&mut self.direct, &mut v.output, frame, &fitted, raw)
                };
                return [a * trim[1], b * v.trim[0], c * trim[4], d * v.trim[1]];
            }
            Comparison::Earlier(v) => v,
        };
        let [dry, linked] = self.direct.compare(&mut earlier.linked, frame, raw);
        let old = earlier.filter.render(frame, raw);
        let channel = |i: usize| {
            let t = &trim[3 * i..];
            let direct = dry.0[i] as f32 * t[1];
            [
                (1. - mix) * old.0[i] as f32 * t[0] + mix * direct,
                (1. - mix) * direct + mix * linked.0[i] as f32 * t[2],
            ]
        };
        let [a, b] = channel(0);
        let [c, d] = channel(1);
        [a, b, c, d]
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Repeat {
    Off,
    Score,
    TwoBars,
    Alternate,
}

impl Repeat {
    fn short(self) -> bool {
        matches!(self, Self::TwoBars | Self::Alternate)
    }
}

pub struct Player {
    plan: Plan,
    grid: grid::Grid,
    take: Take,
    spare_take: Take,
    in_steps: bool,
    source: Source,
    voices: Voices,
    event: usize,
    frame: u32,
    end: u32,
    controls: [Lane; 5],
    trim: [f32; 6],
    link: Ramp,
    revision: Ramp,
    wave: Ramp,
    gain: Ramp,
    running: bool,
    pending_bar: Option<usize>,
    repeat: Repeat,
    loop_start: usize,
    loop_end: u32,
    peak: f32,
}

impl Player {
    pub fn new() -> Result<Self, Error> {
        Self::from_score(&Score::parse(PRESSURE)?)
    }

    /// Direct vs Fitted. Both synthesise the score, with no audio assets.
    pub fn fitted_comparison() -> Result<Self, Error> {
        Self::fitted_from_score(&Score::parse(PRESSURE)?)
    }

    /// Reserve the two-bar comparison buffer before connecting the worklet.
    /// Native play, one-shot renders and exports need no extra storage.
    pub fn fitted_loops() -> Result<Self, Error> {
        let mut player = Self::fitted_comparison()?;
        let longest = (2..=player.bars())
            .map(|end| player.downbeat(end) - player.downbeat(end - 2))
            .max()
            .unwrap_or(0);
        if let Comparison::Fitted(v) = &mut player.voices.comparison {
            v.cache = Some(LoopCache::new(
                &player.voices.direct,
                &v.output,
                longest as usize,
            ));
        }
        Ok(player)
    }

    /// Number of sample frames served from the comparison buffer since startup.
    pub fn reused_frames(&self) -> u64 {
        match &self.voices.comparison {
            Comparison::Fitted(v) => v.cache.as_ref().map_or(0, |cache| cache.hits),
            _ => 0,
        }
    }

    /// Run the same paired voices on a controlled diagnostic score. All six
    /// paths still carry their fixed Pressure trims, independent of this input.
    pub fn from_score(score: &Score) -> Result<Self, Error> {
        Self::build(score, false)
    }

    /// Compare Direct and Fitted on a validated score with the Pressure trims.
    pub fn fitted_from_score(score: &Score) -> Result<Self, Error> {
        Self::build(score, true)
    }

    fn build(score: &Score, fitted: bool) -> Result<Self, Error> {
        let plan = Plan::new(score, 1, RATE)?;
        let patch = plan.patch;
        let end = plan.frames() as u32;
        let mut player = Self {
            plan,
            grid: grid::Grid::new(score.swing()),
            take: Take::new(),
            spare_take: Take::new(),
            in_steps: false,
            source: Source::new(RATE, patch),
            voices: Voices::new(patch, fitted),
            event: 0,
            frame: 0,
            end,
            controls: [Lane::default(); 5],
            trim: TRIM_DB.map(|db| 10_f64.powf(db / 20.) as f32),
            link: Ramp::default(),
            revision: Ramp::default(),
            wave: Ramp::default(),
            gain: Ramp::default(),
            running: false,
            pending_bar: None,
            repeat: Repeat::Off,
            loop_start: 0,
            loop_end: end,
            peak: 0.,
        };
        player.dispatch(true);
        Ok(player)
    }

    pub fn position(&self) -> u32 {
        self.frame
    }
    pub fn frames(&self) -> u32 {
        self.end
    }
    pub fn running(&self) -> bool {
        self.running
    }
    pub fn take_peak(&mut self) -> f32 {
        std::mem::take(&mut self.peak)
    }
    pub fn set_repeat(&mut self, mode: Repeat) {
        let keep_pair = self.repeat.short() && mode.short();
        self.repeat = mode;
        if !keep_pair && self.mode() == Mode::Live && !self.grid.active {
            self.set_region(self.current_bar());
        }
    }

    fn current_bar(&self) -> usize {
        (0..self.bars())
            .rev()
            .find(|&bar| self.downbeat(bar) <= self.frame)
            .unwrap_or(0)
    }

    fn bars(&self) -> usize {
        (self.plan.ticks() / BAR) as usize
    }

    fn downbeat(&self, bar: usize) -> u32 {
        self.plan.frame(bar as u64 * BAR) as u32
    }

    fn set_region(&mut self, bar: usize) {
        if self.repeat.short() {
            self.loop_start = bar.min(self.bars().saturating_sub(2));
            self.loop_end = self.downbeat(self.loop_start + 2);
        } else {
            self.loop_start = 0;
            self.loop_end = self.end;
        }
    }

    /// Compare the old and new filter (false), or the revised filter with
    /// direct vs sweep-linked accent current (true).
    pub fn compare_accent(&mut self, on: bool) {
        self.link
            .set(f64::from(on), if self.running { SWITCH } else { 0 });
    }

    pub fn revised(&self) -> bool {
        self.revision.target == 1.
    }

    pub fn select(&mut self, revised: bool, square: bool) {
        let n = if self.running { SWITCH } else { 0 };
        self.revision.set(f64::from(revised), n);
        self.wave.set(f64::from(square), n);
    }

    /// Cutoff in Hz, resonance and env mod in 0..1, decay in ms, accent in 0..1.
    /// None releases just this control to the performance.
    fn validated(index: usize, target: Option<f64>) -> Result<Option<f64>, Error> {
        control::validated(index, target, RATE)
    }

    fn apply_control(
        &mut self,
        index: usize,
        target: Option<f64>,
        frames: u32,
    ) -> Result<(), Error> {
        let value = Self::validated(index, target)?;
        self.controls[index].set(index, self.source.settings(), value, target, frames);
        Ok(())
    }

    pub fn play(&mut self, on: bool) {
        if on == self.running {
            return;
        }
        if !on && self.steps_waiting() {
            self.grid.armed = false;
            self.grid.cancel_pending();
            self.pending_bar = None;
            self.leave_take();
        }
        if !on && self.mode() == Mode::Record {
            self.leave_take();
        }
        self.running = on;
        if on && self.frame == self.end && !self.grid.active {
            self.jump(0);
        }
        if self.pending_bar.is_none() {
            self.gain
                .set(f64::from(on), if self.frame == 0 && on { 0 } else { FADE });
        }
    }

    /// Cue to an absolute score downbeat. Start a fresh articulation on entry.
    pub fn cue(&mut self, bar: usize) -> Result<(), Error> {
        if bar >= self.bars() {
            return Err(Error::Range("cue bar"));
        }
        self.leave_take();
        self.use_steps_take(false);
        self.grid.armed = false;
        self.seek(bar);
        Ok(())
    }

    fn seek(&mut self, bar: usize) {
        if self.gain.value == 0. {
            self.jump(bar);
        } else {
            self.pending_bar = Some(bar);
            if self.gain.target != 0. {
                self.gain.set(0., FADE);
            }
        }
    }

    fn jump(&mut self, bar: usize) {
        self.pending_bar = None;
        self.set_region(bar);
        self.frame = self.downbeat(bar);
        self.event = self
            .plan
            .events()
            .partition_point(|event| event.frame < u64::from(self.frame));
        self.source = Source::new(RATE, self.plan.patch);
        self.voices
            .reset(self.plan.patch, (!self.grid.armed).then_some(self.frame));
        self.grid.active = false;
        if self.grid.armed {
            self.loop_end = self
                .grid
                .start(&self.plan, bar, self.take.armed, self.take_frames());
            self.loop_start = bar;
            // Hold the downbeat's controls throughout the scratch loop.
            if let Action::Sweep { from, frames, .. } = self.plan.events()[self.event].action {
                self.apply(Action::Sweep {
                    from,
                    to: from,
                    frames,
                });
            }
            if self.grid.limit.is_some() {
                self.frame = 0;
                self.enter_take(0);
            }
        } else {
            self.dispatch(true);
            self.enter_take(bar);
        }
        // The region tail fades independently of the transport gain. Always
        // start a cued phrase from silence, including on subsequent passes.
        self.gain = Ramp::default();
        self.gain.set(
            f64::from(self.running),
            if self.running && self.frame > 0 {
                FADE
            } else {
                0
            },
        );
    }

    fn apply(&mut self, action: Action) {
        self.source.apply(action);
        if let Comparison::Fitted(v) = &mut self.voices.comparison {
            v.source.apply(action);
        }
    }

    fn dispatch(&mut self, entry: bool) {
        while let Some(event) = self.plan.events().get(self.event) {
            if event.frame != u64::from(self.frame) {
                break;
            }
            let mut action = event.action;
            if entry && let Action::Note { legato, .. } = &mut action {
                *legato = false;
            }
            self.apply(action);
            self.event += 1;
        }
    }

    fn settings(&mut self) -> Settings {
        control::read(&mut self.controls, self.source.settings())
    }

    pub fn panel(&self) -> [f64; 5] {
        let p = self.source.settings();
        let mut values = [p.cutoff, p.resonance, p.env_mod, p.decay, p.accent];
        for (v, lane) in values.iter_mut().zip(self.controls) {
            if lane.manual || lane.ramp.left > 0 {
                *v = lane.ramp.value;
            }
        }
        values[3] = -1000. / (RATE as f64 * values[3].ln());
        values
    }

    /// Also used by the build to measure the four reference waveforms.
    pub fn stems(&mut self) -> [f32; 4] {
        if self.gain.value == 0. && self.gain.target == 0. {
            return [0.; 4];
        }
        self.automation();
        if self.grid.active {
            if let Some(action) = self.grid.event(self.frame, &self.plan) {
                self.apply(action);
            }
        } else {
            self.dispatch(false);
        }
        let p = self.settings();
        let frame = self.source.advance(p);
        let mix = self.link.advance() as f32;
        let mut samples = self
            .voices
            .render(&frame, p, mix, &self.trim, self.repeat.short());
        let limit = if self.grid.active {
            self.grid.limit
        } else {
            None
        };
        let fade_end = if self.grid.active && !self.steps_waiting() {
            limit
        } else {
            Some(limit.unwrap_or(self.loop_end).min(self.loop_end))
        };
        let tail = fade_end.map_or(1., |end| {
            (end - self.frame - 1).min(FADE) as f64 / FADE as f64
        });
        let gain = self.gain.advance() * tail;
        for value in &mut samples {
            *value *= gain as f32;
        }
        self.frame += 1;
        if let Some(bar) = self.pending_bar
            && (gain == 0. || self.frame == self.loop_end)
        {
            self.jump(bar);
        } else if limit == Some(self.frame) {
            self.leave_take();
            self.running = false;
            self.gain.set(0., 0);
            // Keep the completed take readable. Play alone returns to live
            // looping at the same order, with no out-of-range frame cursor.
            self.grid.rewind_order();
            self.grid.armed = true;
            self.jump(self.loop_start);
        } else if self.grid.active && self.frame == self.loop_end {
            // Leave oscillator, envelope and slide history intact at the seam.
            (self.frame, self.loop_end) = self.grid.wrap(&self.plan);
        } else if self.frame == self.loop_end {
            let in_take = self.take.mode != Mode::Live;
            self.leave_take();
            if self.repeat != Repeat::Off && self.running {
                // The current tail sample is zero. Select the other voice
                // before the new downbeat, even inside a device block.
                if self.repeat == Repeat::Alternate {
                    self.revision.set(1. - self.revision.target, 0);
                }
                if in_take {
                    self.take.armed = Mode::Replay;
                    self.jump(self.take.bar);
                } else {
                    self.jump(self.loop_start);
                }
            } else {
                if self.frame != self.end {
                    self.set_region(self.current_bar());
                }
                self.running = false;
                self.gain.set(0., 0);
            }
        }
        samples
    }

    pub fn fill(&mut self, out: &mut [f32]) {
        for x in out {
            let [a, b, c, d] = self.stems();
            let revision = self.revision.advance() as f32;
            let square = self.wave.advance() as f32;
            let saw = (1. - revision) * a + revision * b;
            let pulse = (1. - revision) * c + revision * d;
            *x = (1. - square) * saw + square * pulse;
            self.peak = self.peak.max(x.abs());
        }
    }
}
