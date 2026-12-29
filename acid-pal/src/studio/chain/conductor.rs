//! Local performance policy. The original swung step clock owns every turn.
mod evolution;
use super::{Chain, Error, Holds, Step};
use std::sync::atomic::Ordering::Relaxed;

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(usize)]
enum Phase {
    Open = 1,
    Build,
    Drop,
    Return,
}

#[derive(Default)]
struct Phrase {
    bars: usize,
    weight: usize,
    replies: usize,
    // A release ends a continuous hold. Never read the guided targets here.
    start: Holds,
    last: Holds,
    released: [i32; 5],
}

impl Phrase {
    fn sample(&mut self, values: Holds) {
        for (i, v) in values.into_iter().enumerate() {
            if v.is_none() && self.last[i].is_some() {
                self.released[i] = self.vote(i);
            }
            if v.is_none() || self.start[i].is_none() {
                self.start[i] = v;
            }
        }
        self.last = values;
    }

    fn vote(&self, i: usize) -> i32 {
        let (Some(a), Some(b)) = (self.start[i], self.last[i]) else {
            return 0;
        };
        let (lo, hi) = match i {
            0 | 3 => (a / std::f64::consts::SQRT_2, a * std::f64::consts::SQRT_2),
            1 => (a - 0.08, a + 0.08),
            _ => (a - 0.12, a + 0.12),
        };
        let weight = if i == 0 { 3 } else { 1 };
        if b >= hi {
            weight
        } else if b <= lo {
            -weight
        } else {
            0
        }
    }

    fn motion(&self, include_releases: bool) -> i32 {
        (0..5)
            .map(|i| {
                if include_releases && self.last[i].is_none() {
                    self.released[i]
                } else {
                    self.vote(i)
                }
            })
            .sum()
    }
}

pub(super) struct Conductor {
    follow: Option<evolution::Follow>,
    recent: [usize; 8],
    complete: usize,
    phase: Phase,
    phrase: Phrase,
    from: f64,
    to: f64,
    fallback: Option<usize>,
    recovered: bool,
}

impl Conductor {
    fn new(bar: usize) -> Self {
        let (phase, from, to) = match (bar / 4) % 4 {
            0 => (Phase::Open, 0.08, 0.25),
            1 => (Phase::Build, 0.25, 1.),
            2 => (Phase::Drop, 0.68, 0.47),
            _ => (Phase::Return, 0.47, 0.08),
        };
        Self {
            follow: None,
            recent: [0; 8],
            complete: 0,
            phase,
            from,
            to,
            phrase: Phrase::default(),
            fallback: None,
            recovered: false,
        }
    }

    fn finish_phrase(&mut self, reserved: bool) {
        let p = std::mem::take(&mut self.phrase);
        let motion = p.motion(self.follow.is_some());
        // Weight attacks twice, accents and slides once. A busy reply gets
        // room to breathe. A reserved launch always keeps its downbeat.
        let busy = p.weight >= p.bars * 22;
        // A partial phrase at arming has no vote in the longer arc.
        if p.bars == 4 {
            self.recent.rotate_left(1);
            self.recent[7] = p.weight;
            self.complete = (self.complete + 1).min(8);
        }
        let saturated = self.complete >= 4
            && self.recent.iter().filter(|&&v| v >= 88).count() * 4 >= self.complete * 3;
        if let Some(follow) = &mut self.follow {
            self.phase = follow.turn(&p, motion, saturated);
            return;
        }
        let ease = motion <= -2 || p.weight == 0;
        let push = motion >= 2 || (p.replies > 0 && !busy && p.weight > 0);
        self.phase = match self.phase {
            Phase::Build if reserved => Phase::Drop,
            Phase::Drop => Phase::Return,
            _ if ease || (busy && p.replies > 0 && !push) => Phase::Return,
            Phase::Build => Phase::Drop,
            Phase::Return if !push => Phase::Open,
            _ => Phase::Build,
        };
        self.from = self.to;
        self.to = match self.phase {
            Phase::Open => 0.25,
            // After sustained activity leave headroom on the next climb.
            // A deliberate upward sweep still takes precedence.
            Phase::Build if saturated && motion < 2 => 0.60,
            Phase::Build if busy => 0.74,
            Phase::Build if motion >= 2 => 1.,
            Phase::Build => 0.88,
            Phase::Drop => 0.47,
            Phase::Return => 0.08,
        };
        if self.phase == Phase::Drop {
            self.from = 0.68;
        }
    }
}

impl Chain {
    pub(super) fn building(&self) -> bool {
        self.conductor
            .as_ref()
            .is_some_and(|c| c.phase == Phase::Build)
    }

    pub fn conduct(&mut self) -> Result<(), Error> {
        if self.score.locked() {
            return Err(Error::Locked);
        }
        if self.evolving()
            || self.stopping
            || self.finished()
            || self.output.replay.is_some()
            || self.pending.is_some()
            || self.latched.is_some()
            || self.score.revision() == u64::MAX
        {
            return Err(Error::Range("conductor needs an unlocked live pass"));
        }
        self.conductor
            .get_or_insert_with(|| Conductor::new(self.bar));
        Ok(())
    }

    /// 0 off, 1 opening, 2 build, 3 drop, 4 return, 5 recovery.
    pub fn conductor_phase(&self) -> usize {
        match &self.conductor {
            None => 0,
            Some(c) if c.recovered => 5,
            Some(c) => c.phase as usize,
        }
    }

    pub(super) fn recover_silence(&mut self, call: Option<&[Step; 16]>) {
        let Some(c) = &mut self.conductor else { return };
        c.recovered = false;
        let slot = self.order[self.bar];
        let pattern = &self.score.patterns()[slot - 1];
        // Never borrow an unseen bank entry or a line that needs a slide exit.
        if c.follow.is_none()
            && self.playing.is_none()
            && matches!(pattern.steps[0], Step::Note { .. })
            && pattern.outgoing_slide().is_none()
        {
            c.fallback = Some(slot);
        }
        let played = self.playing.as_ref().map_or(&pattern.steps, |a| &a.steps);
        // The input is the player's line (including fills and replies), never
        // the local variation. Otherwise a busy answer could drive its own vote.
        if let Some(follow) = &mut c.follow {
            if self.bar < follow.first_bar {
                return;
            }
            // Vote on the original input once. Neither its monitor copy nor
            // the generated reply becomes a new hook or an extra call.
            follow.observe(
                call.unwrap_or(played),
                call.is_some() || self.human_fill || self.playing.is_some(),
                call.is_none() && self.evolved.is_none(),
            );
        }
        c.phrase.bars += 1;
        c.phrase.replies += usize::from(self.playing.is_some());
        c.phrase.weight += activity(call.unwrap_or(played));
        let next = self.bar + 1;
        if next.is_multiple_of(4) {
            c.finish_phrase(self.answers[0].is_some());
        }
        if c.follow.is_none()
            && self.answers[0].is_none()
            && played.iter().all(|s| matches!(s, Step::Rest))
            && self.score.patterns()[self.order[next] - 1]
                .steps
                .iter()
                .all(|s| matches!(s, Step::Rest))
            && let Some(fill) = c.fallback
        {
            self.order[next] = fill;
            c.recovered = true;
        }
    }

    pub(super) fn guidance(&mut self, end: u64) -> (u64, Holds) {
        let frame = self.position();
        let ticks = &self.panel.boundaries[self.bar * 16..][..16];
        let next = ticks.partition_point(|&f| f <= frame);
        let until = ticks.get(next).copied().unwrap_or(end);
        let c = self
            .conductor
            .as_mut()
            .expect("guidance requires conductor");
        let tick = (self.bar % 4) * 16 + next.saturating_sub(1);
        let t = tick as f64 / 63.;
        let curve = if c.phase == Phase::Build { t * t } else { t };
        let energy = c.from + (c.to - c.from) * curve;
        let written = self.score.panel(self.bar);
        let held = |i: usize| f64::from_bits(self.panel.switches.dials[i].load(Relaxed));
        c.phrase.sample(std::array::from_fn(|i| {
            let value = held(i);
            (value >= 0.).then_some(value)
        }));
        if let Some(follow) = &mut c.follow {
            return (until, follow.guidance(tick, held(1), held(0)));
        }
        // Follow a human filter close by backing off the unheld accent.
        // Ease the filter rise when the human pushes resonance hard.
        let space = if held(1) > 0.88 { 0.62 } else { 1. };
        let cutoff = held(0);
        let pressure = if cutoff >= 0. {
            (cutoff / 500.).clamp(0.3, 1.)
        } else {
            1.
        };
        let drop = if c.phase == Phase::Drop && self.bar.is_multiple_of(4) {
            0.18 * (1. - tick as f64 / 16.)
        } else {
            0.
        };
        let targets = [
            Some(
                (0.35 * f64::from(written.cutoff_hz) + 90. + 1650. * energy * energy * space)
                    .min(6000.),
            ),
            Some(0.45 * written.resonance + 0.2 + 0.32 * energy),
            None,
            None,
            Some(((0.4 * written.accent + 0.16 + 0.38 * energy + drop) * pressure).min(1.)),
        ];
        (until, targets)
    }
}

/// Twice the attack count plus slides and accents, per played bar.
pub fn activity(steps: &[Step; 16]) -> usize {
    steps
        .iter()
        .map(|step| match step {
            Step::Note { accent, slide, .. } => 2 + usize::from(*accent) + usize::from(*slide),
            _ => 0,
        })
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_pressure_ages_out_and_an_explicit_rise_wins() {
        let mut c = Conductor::new(0);
        for i in 0..13 {
            c.phrase.bars = 4;
            c.phrase.weight = if i < 7 { 100 } else { 42 };
            if i == 8 {
                c.phrase.sample([Some(120.), None, None, None, None]);
                c.phrase.sample([Some(600.), None, None, None, None]);
            }
            c.finish_phrase(false);
            match i {
                0 => assert_eq!(c.to, 0.74),
                4 => assert_eq!(c.to, 0.60),
                8 => assert_eq!(c.to, 1.0),
                12 => assert_eq!(c.to, 0.88),
                _ => {}
            }
        }
        assert_eq!(c.recent, [100, 100, 42, 42, 42, 42, 42, 42]);
    }
}
