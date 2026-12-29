//! Opt-in live interpretation. Only explicit player input and the source line
//! vote. No generated note or guided dial is mistaken for another gesture.
use super::{Chain, Error, Holds, Phase, Phrase, Step, activity};
use crate::score::{
    Pattern,
    proposal::{
        Personality,
        evolution::{breakdown, handover},
    },
};

type Row = [Step; 16];

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(usize)]
enum Reason {
    Listen = 1,
    Lift,
    Ease,
    Breakdown,
    Recall,
    Busy,
    Sparse,
    Develop,
}

pub(super) struct Follow {
    pub(super) first_bar: usize,
    route: [Personality; 3],
    from: usize,
    to: usize,
    reason: Reason,
    blend: usize,
    peak_phrases: usize,
    calls: usize,
    call_weight: usize,
    hook: Option<Row>,
    quote: bool,
    entrance: [f64; 5],
    destination: [f64; 5],
}

fn outgoing(steps: Row) -> bool {
    Pattern {
        steps,
        cutoff_hz: 100,
    }
    .outgoing_slide()
    .is_some()
}

impl Follow {
    fn new(route: [Personality; 3], entrance: [f64; 5], first_bar: usize) -> Self {
        Self {
            first_bar,
            route,
            from: 0,
            to: 0,
            reason: Reason::Listen,
            blend: 0,
            peak_phrases: 0,
            calls: 0,
            call_weight: 0,
            hook: None,
            quote: false,
            entrance,
            destination: route[0].profile().target,
        }
    }

    pub(super) fn observe(&mut self, row: &Row, call: bool, heard: bool) {
        if call {
            self.calls += 1;
            self.call_weight += activity(row);
        }
        // An opening bar or a later fill/reply can become the recurring hook.
        // Never copy an exit that depends on the original following downbeat.
        if heard
            && (call || self.hook.is_none())
            && matches!(row[0], Step::Note { .. })
            && !outgoing(*row)
        {
            self.hook = Some(*row);
            self.quote = call;
        }
    }

    pub(super) fn turn(&mut self, p: &Phrase, motion: i32, saturated: bool) -> Phase {
        use Reason::*;
        let calls = std::mem::take(&mut self.calls);
        let weight = std::mem::take(&mut self.call_weight);
        let current = self.to;
        self.peak_phrases = if current == 2 {
            self.peak_phrases + 1
        } else {
            0
        };
        let up = (current + 1).min(2);
        let down = current.saturating_sub(1);
        // A player sweep outweighs density. Allow one breath before the
        // callback, even if the held cutoff is still falling. Don't turn a
        // single busy passage into a runaway series of builds.
        let (next, reason, phase) = if self.reason == Breakdown {
            (0, Recall, Phase::Open)
        } else if motion <= -2 {
            (0, Breakdown, Phase::Return)
        } else if motion >= 2 {
            (up, Lift, Phase::Build)
        } else if motion < 0 || p.weight == 0 {
            (down, Ease, Phase::Return)
        } else if calls > 0 {
            if weight >= calls * 22 {
                (down, Busy, Phase::Return)
            } else if weight == 0 {
                (down, Ease, Phase::Return)
            } else {
                (up, Sparse, Phase::Build)
            }
        } else if self.peak_phrases >= 2 || (current == 2 && saturated) {
            (0, Breakdown, Phase::Return)
        } else if current == 2 {
            (current, Develop, Phase::Drop)
        } else if p.weight >= 22 * p.bars && !matches!(self.reason, Busy | Recall) {
            (current, Busy, Phase::Open)
        } else if p.weight <= 12 * p.bars {
            (up, Sparse, Phase::Build)
        } else {
            (up, Develop, Phase::Build)
        };
        self.from = current;
        self.to = next;
        self.reason = reason;
        self.entrance = self.destination;
        self.destination = self.route[next].profile().target;
        match reason {
            Breakdown => self.destination = [94., 0.56, 0.17, 640., 0.18],
            Busy | Ease => {
                self.destination[0] *= 0.72;
                self.destination[2] *= 0.85;
                self.destination[4] *= 0.74;
            }
            // At the end of the route answer another sweep by alternating
            // articulation pressure rather than pinning the same five values.
            Develop | Lift | Sparse if current == 2 && self.peak_phrases % 2 == 1 => {
                self.destination = self.route[next].sustain();
            }
            _ => {}
        }
        phase
    }

    fn row(&mut self, source: Row, offset: usize) -> Option<Row> {
        // Preserve a written breath. Only an explicitly played call can
        // replace the opening hook, including during a breakdown.
        if self.reason == Reason::Listen || !matches!(source[0], Step::Note { .. }) {
            return None;
        }
        let hook = self.hook.unwrap_or(source);
        if self.reason == Reason::Breakdown {
            return Some(breakdown(
                self.route[self.from].voice(source, offset),
                offset,
                4,
                hook[0],
            ));
        }
        if self.reason == Reason::Recall && offset == 0 {
            self.quote = false;
            return Some(hook);
        }
        // Answer the next eligible bar using the player's pitches, then
        // rejoin the chain. Quoting never moves the arrangement clock.
        let line = if std::mem::take(&mut self.quote) {
            hook
        } else {
            source
        };
        let from = self.route[self.from].voice(line, offset);
        let to = self.route[self.to].voice(line, offset);
        Some(handover(from, to, offset, 4))
    }

    pub(super) fn guidance(&mut self, tick: usize, resonance: f64, cutoff: f64) -> Holds {
        // Shared swung sixteenths determine interpolation, independent of
        // device period. The renderer gives held controls final precedence.
        self.blend = (100 * tick + 31) / 63;
        let t = tick as f64 / 63.;
        let t = match self.reason {
            Reason::Breakdown | Reason::Ease => t * (2. - t),
            Reason::Lift => t * t,
            _ => t * t * (3. - 2. * t),
        };
        let mut dials: [f64; 5] = std::array::from_fn(|i| {
            self.entrance[i] + (self.destination[i] - self.entrance[i]) * t
        });
        if resonance > 0.88 {
            dials[0] = (dials[0] * 0.65).max(40.);
        }
        if cutoff >= 0. {
            dials[4] *= (cutoff / 500.).clamp(0.30, 1.);
        }
        dials.map(Some)
    }
}

impl Chain {
    /// Arm the chosen route for the remainder of this live pass or until cut.
    /// The current phrase listens before any notes are changed.
    pub fn evolve(&mut self, route: [Personality; 3]) -> Result<(), Error> {
        if route[0] == route[1] || route[1] == route[2] {
            return Err(Error::Range("use different neighbouring personalities"));
        }
        if self.bar() >= self.base.len() {
            return Err(Error::Range("no remaining downbeat"));
        }
        if self.conductor.is_some() {
            return Err(Error::Range("cut current guidance before changing route"));
        }
        self.conduct()?;
        // At an exact downbeat the transport still reports the bar whose
        // last sample was rendered. Only observe music from this point on.
        let boundary = self.panel.boundaries[self.bar() * 16];
        let first_bar = self.bar + usize::from(self.position() == boundary);
        let p = self.score.panel(first_bar);
        let entrance = [
            p.cutoff_hz.into(),
            p.resonance,
            p.env_mod,
            p.decay_ms.into(),
            p.accent,
        ];
        let c = self.conductor.as_mut().expect("armed conductor");
        c.phase = Phase::Open;
        c.follow = Some(Follow::new(route, entrance, first_bar));
        Ok(())
    }

    pub(crate) fn live_personality(&self) -> Option<Personality> {
        let f = self.conductor.as_ref()?.follow.as_ref()?;
        Some(f.route[f.to])
    }

    pub(crate) fn evolving(&self) -> bool {
        self.conductor.as_ref().is_some_and(|c| c.follow.is_some())
    }

    /// Source and destination style, decision, row state and phrase progress.
    /// Row state 1 stays visible through the last sample of a cancelled bar.
    pub fn evolution_status(&self) -> [usize; 5] {
        let played = if self.evolved.is_some() {
            1
        } else if self.bank_limited {
            2
        } else {
            0
        };
        let Some(f) = self.conductor.as_ref().and_then(|c| c.follow.as_ref()) else {
            return [0, 0, 0, played, 0];
        };
        let id = |v: Personality| match v {
            Personality::Hypnotic => 1,
            Personality::Industrial => 2,
            Personality::Psychedelic => 3,
            Personality::PeakTime => 4,
        };
        [
            id(f.route[f.from]),
            id(f.route[f.to]),
            f.reason as usize,
            played,
            f.blend,
        ]
    }

    pub(crate) fn evolve_bar(&mut self, legato: bool) {
        let source = self.score.patterns()[self.pattern() - 1].steps;
        let follow = self
            .conductor
            .as_mut()
            .and_then(|c| c.follow.as_mut())
            .expect("armed evolution");
        let Some(mut steps) = follow.row(source, self.bar % 4) else {
            return;
        };
        // Leave the slide destination in place if a breakdown would erase it.
        if legato && !matches!(steps[0], Step::Note { .. }) {
            return;
        }
        // A new pickup must be safe both if an answer launches and if it is
        // cut. Preserve existing exits only where both destinations sound.
        let next = (self.bar + 1) % self.order.len();
        let landing = self.score.patterns()[self.order[next] - 1].steps[0];
        if outgoing(steps)
            && (!matches!(landing, Step::Note { .. })
                || self.answers[0].is_some_and(|a| !matches!(a.steps[0], Step::Note { .. })))
            && let Some(Step::Note { slide, .. }) =
                steps.iter_mut().rev().find(|s| **s != Step::Tie)
        {
            *slide = false;
        }
        if crate::score::validate_steps(&steps, self.bar).is_err() {
            return;
        }
        if self.slot(&steps).is_none() && !self.room_for(&[steps]) {
            self.bank_limited = true;
            return;
        }
        self.evolved = Some(steps);
    }
}
