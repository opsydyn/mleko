//! Integer musical time. Rounding a step once and adding it repeatedly drifts.
use crate::score::{Error, Panel, Patch, Score, Step, Wave};

pub(crate) const SIXTEENTH: u64 = 1200;
pub(crate) const BAR: u64 = SIXTEENTH * 16;
pub(crate) const CLOCK: u64 = SIXTEENTH / 6;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Action {
    Sweep {
        from: Panel,
        to: Panel,
        frames: u64,
    },
    Note {
        pitch: u8,
        accent: bool,
        legato: bool,
    },
    Release,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Event {
    pub tick: u64,
    pub frame: u64,
    pub action: Action,
}

pub struct Plan {
    events: Vec<Event>,
    rate: u32,
    bpm: u16,
    bars: usize,
    cycle_bars: usize,
    pub(crate) motion: Option<crate::motion::Track>,
    pub(crate) patch: Patch,
    pub(crate) voicing: crate::voice::Voicing,
}

pub(crate) fn boundary(step: usize, swing: u8) -> u64 {
    let straight = step as u64 * SIXTEENTH;
    if step % 2 == 1 {
        straight + (swing as u64 - 50) * (SIXTEENTH / 50)
    } else {
        straight
    }
}

impl Plan {
    pub fn new(score: &Score, loops: usize, rate: u32) -> Result<Self, Error> {
        if !(44100..=96000).contains(&rate) {
            return Err(Error::Range("sample rate (44100–96000)"));
        }
        if loops == 0 || loops > 256 / score.bars() {
            return Err(Error::Range("total bars (1–256)"));
        }
        let bars = score.bars() * loops;
        let mut plan = Self {
            events: Vec::with_capacity(33 * bars),
            rate,
            bpm: score.bpm(),
            bars,
            cycle_bars: score.bars(),
            motion: None,
            patch: score.patch(),
            voicing: crate::voice::Voicing::Direct,
        };
        let mut legato = false;
        for bar in 0..bars {
            legato = plan.push_bar(score, bar, score.pattern(bar), legato);
        }
        Ok(plan)
    }

    fn push_bar(
        &mut self,
        score: &Score,
        bar: usize,
        pattern: &crate::score::Pattern,
        mut legato: bool,
    ) -> bool {
        let at = |i| boundary(i, score.swing());
        let start = bar as u64 * BAR;
        self.push(
            start,
            Action::Sweep {
                from: score.panel(bar),
                to: score.panel(bar + 1),
                frames: self.frame(start + BAR) - self.frame(start),
            },
        );
        for (i, step) in pattern.steps.iter().enumerate() {
            let Step::Note {
                pitch,
                accent,
                gate,
                slide,
            } = *step
            else {
                continue;
            };
            self.push(
                start + at(i),
                Action::Note {
                    pitch,
                    accent,
                    legato,
                },
            );
            let ties = pattern.steps[i + 1..]
                .iter()
                .take_while(|s| matches!(s, Step::Tie))
                .count();
            let last = i + ties;
            // On the last pass there is no destination beyond the end.
            legato = slide && (last < 15 || bar + 1 < self.bars);
            if !legato {
                let off = at(last) + (at(last + 1) - at(last)) * u64::from(gate) / 12;
                self.push(start + off, Action::Release);
            }
        }
        legato
    }

    /// Keep absolute event times and remove only the skipped, unplayed prefix.
    pub(crate) fn begin_at(&mut self, bar: usize) -> Result<u64, Error> {
        if bar >= self.bars {
            return Err(Error::Range("offline start bar"));
        }
        let frame = self.frame(bar as u64 * BAR);
        let skip = self.events.partition_point(|event| event.frame < frame);
        self.events.drain(..skip);
        // A slide entering the silent warmup has no preceding sounding note.
        if let Some(Event {
            action: Action::Note { legato, .. },
            ..
        }) = self.events.get_mut(1)
        {
            *legato = false
        }
        Ok(frame)
    }

    /// A live launch replaces only the upcoming events. One bar needs
    /// at most a sweep plus 16 attacks and releases, already reserved by new.
    #[cfg(feature = "arrangement")]
    pub(crate) fn live_bar(
        &mut self,
        score: &Score,
        bar: usize,
        pattern: &crate::score::Pattern,
        legato: bool,
    ) {
        self.events.clear();
        self.push_bar(score, bar, pattern, legato);
    }

    /// Audition the same timeline with another oscillator, without editing the score.
    pub fn with_wave(mut self, wave: Wave) -> Self {
        self.patch.wave = wave;
        self
    }

    /// Select the measured voice without changing any notes, controls or events.
    pub fn with_fitted_voice(mut self) -> Self {
        self.voicing = crate::voice::Voicing::Fitted;
        self
    }

    /// Keep the calibrated filter and use the coupled accent and integrated glide.
    pub fn with_evolution_voice(mut self) -> Self {
        self.voicing = crate::voice::Voicing::Evolution;
        self
    }

    /// Attach the five recorded lanes from a Steps performance to the
    /// paired native score. Validation and rescaling finish before playback.
    pub fn with_motion(mut self, json: &str) -> Result<Self, Error> {
        let cycle = self.cycle_bars as u64 * BAR;
        let starts = (0..self.bars / self.cycle_bars)
            .map(|i| self.frame(i as u64 * cycle))
            .collect();
        self.motion = Some(crate::motion::Track::parse(
            json,
            self.rate,
            self.cycle_bars,
            self.scaled(cycle, 48000),
            self.frame(self.ticks()),
            starts,
        )?);
        Ok(self)
    }

    fn push(&mut self, tick: u64, action: Action) {
        self.events.push(Event {
            tick,
            frame: self.frame(tick),
            action,
        });
    }

    fn scaled(&self, tick: u64, units_per_second: u64) -> u64 {
        let denominator = SIXTEENTH * u64::from(self.bpm);
        (tick * 15 * units_per_second + denominator / 2) / denominator
    }

    pub(crate) fn frame(&self, tick: u64) -> u64 {
        self.scaled(tick, self.rate.into())
    }
    pub(crate) fn nanos(&self, tick: u64) -> u64 {
        self.scaled(tick, 1_000_000_000)
    }
    pub(crate) fn ticks(&self) -> u64 {
        BAR * self.bars as u64
    }
    pub fn frames(&self) -> u64 {
        self.motion
            .as_ref()
            .map_or_else(|| self.frame(self.ticks()), |track| track.end)
    }
    pub fn bpm(&self) -> u16 {
        self.bpm
    }
    pub fn rate(&self) -> u32 {
        self.rate
    }
    pub fn events(&self) -> &[Event] {
        &self.events
    }
}
