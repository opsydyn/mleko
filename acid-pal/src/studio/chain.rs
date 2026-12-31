//! A finite arrangement with manual cues and bounded agent answers. The callback owns
//! the scheduling cursor. No timer, IPC or heap traffic at a downbeat.
use super::{Error, Holds, Panel, Renderer, Score, Take, Wave, prepare, record};

pub mod bridge;
mod conductor;
mod midi;
pub use conductor::activity;
#[cfg(target_arch = "wasm32")]
mod wasm;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cue {
    Fill(usize),
    Latch(usize),
    Return,
}

use crate::score::{Pattern, Step};

#[derive(Clone, Copy)]
struct AnswerBar {
    steps: [Step; 16],
    slot: u8,
    offset: u8,
}

pub struct Chain {
    // At most three eight-bar replies, separated by one human bar.
    answers: [Option<AnswerBar>; 27],
    playing: Option<AnswerBar>,
    // Temporary rows are audible until the end of the bar, even after Cut.
    evolved: Option<[Step; 16]>,
    bank_limited: bool,
    human_fill: bool,
    // Only downbeats actually rendered appear in a take. Reserve all space before launch.
    played: Vec<usize>,
    added: Vec<[Step; 16]>,
    score: Score,
    base: Vec<usize>,
    order: Vec<usize>,
    output: Renderer,
    panel: Panel,
    bar: usize,
    pending: Option<Cue>,
    latched: Option<usize>,
    stopping: bool,
    conductor: Option<conductor::Conductor>,
    midi: Option<midi::Exchange>,
}

impl Chain {
    pub fn new(score: Score, wave: Wave, rate: u32, recording: bool) -> Result<Self, Error> {
        let setup = if recording { record } else { prepare };
        let (output, panel) = setup(&score, wave, rate, 1, [None; 5])?;
        Ok(Self::install(score, output, panel))
    }

    /// Private offline comparison. Start one silent bar before the requested
    /// downbeat and retain the original absolute time and automation.
    pub fn audition(score: Score, first: usize, last: usize) -> Result<Self, Error> {
        let range = crate::audition::Window::new(&score, first, last)?;
        let wave = score.wave();
        let mut chain = Self::new(score, wave, crate::audition::RATE, false)?;
        chain.bar = range.first.saturating_sub(2);
        chain.output.solo.begin_at(chain.bar)?;
        Ok(chain)
    }

    pub fn replay(take: &Take, rate: u32) -> Result<Self, Error> {
        let (output, panel) = take.replay(rate, 1)?;
        Ok(Self::install(take.score().clone(), output, panel))
    }

    /// Re-record just one lane on the take's own sample clock.
    pub fn punch(take: &Take, first: usize, last: usize, lane: usize) -> Result<Self, Error> {
        let punch = super::take::punch::Punch::new(take, first, last, lane)?;
        let mut run = Self::replay(take, take.rate())?;
        run.output.replay.as_mut().expect("installed replay").punch = Some(punch);
        Ok(run)
    }

    pub fn punch_move(&mut self, lane: usize, value: Option<f64>) -> Result<(), Error> {
        self.output
            .replay
            .as_mut()
            .and_then(|r| r.punch.as_mut())
            .ok_or(Error::Range("no punch armed"))?
            .stage(lane, value)
    }

    pub fn punch_status(&self) -> Option<(usize, bool)> {
        self.output
            .replay
            .as_ref()?
            .punch
            .as_ref()
            .map(|p| (p.count(), p.complete()))
    }

    fn install(score: Score, output: Renderer, panel: Panel) -> Self {
        let base = score.order();
        Self {
            answers: [None; 27],
            playing: None,
            evolved: None,
            bank_limited: false,
            human_fill: false,
            played: vec![0; base.len()],
            added: Vec::with_capacity(64 - score.patterns().len()),
            order: base.clone(),
            base,
            score,
            output,
            panel,
            bar: 0,
            pending: None,
            latched: None,
            stopping: false,
            conductor: None,
            midi: None,
        }
    }

    pub fn position(&self) -> u64 {
        self.output.solo.position()
    }
    pub fn frames(&self) -> u64 {
        self.panel.frames
    }
    pub fn finished(&self) -> bool {
        self.output.solo.finished()
    }
    pub fn set(&self, values: Holds) -> Result<(), Error> {
        if self.punch_status().is_some() {
            return Err(Error::Range("use the armed lane"));
        }
        self.panel.set(values)
    }
    /// Player panel 0..5, Astra/player trims 5..7, mutes 7..9, solos 9..11.
    /// Releasing a lane restores the recorded target or the patch default.
    pub fn mix_control(&mut self, index: usize, value: Option<f64>) -> Result<(), Error> {
        if self.stopping || self.finished() || self.punch_status().is_some() {
            return Err(Error::Range("mixer unavailable"));
        }
        self.output.duet.mixer.set(index, value)
    }

    pub fn mix_values(&self) -> [f64; 11] {
        self.output.duet.mixer.values()
    }

    pub fn values(&self) -> [f64; 5] {
        self.output.solo.panel()
    }
    /// Accumulate the peak across block splits until the display consumes it.
    pub fn take_peak(&mut self) -> f32 {
        std::mem::take(&mut self.output.meter.peak)
    }
    pub fn moves(&self) -> usize {
        self.output.meter.moves
    }
    pub fn bar(&self) -> usize {
        self.bar + 1
    }
    pub fn step(&self) -> usize {
        let last = self.position().saturating_sub(1);
        self.panel.boundaries[self.bar * 16..][..16]
            .partition_point(|&f| f <= last)
            .max(1)
    }
    pub fn pattern(&self) -> usize {
        self.order[self.bar]
    }
    pub fn latched(&self) -> Option<usize> {
        self.latched
    }
    pub fn pending(&self) -> Option<Cue> {
        self.pending
    }
    pub fn cancel(&mut self) {
        self.pending = None;
        self.cut_answers();
    }

    pub fn cut_answers(&mut self) {
        self.conductor = None;
        self.disconnect_midi();
        self.answers.fill(None);
    }

    pub fn answering(&self) -> Option<(u8, u8)> {
        self.playing.map(|x| (x.slot, x.offset))
    }
    pub fn next_answer(&self) -> Option<(u8, usize)> {
        self.answers.iter().enumerate().find_map(|(i, a)| {
            a.filter(|x| x.offset == 0)
                .map(|x| (x.slot, self.bar() + i + 1))
        })
    }
    pub fn answer_count(&self) -> usize {
        self.answers
            .iter()
            .flatten()
            .filter(|x| x.offset == 0)
            .count()
    }
    fn outgoing(&self) -> bool {
        if let Some(steps) = self.playing.map(|a| a.steps).or(self.evolved) {
            return Pattern {
                steps,
                cutoff_hz: 100,
            }
            .outgoing_slide()
            .is_some();
        }
        self.score.patterns()[self.pattern() - 1]
            .outgoing_slide()
            .is_some()
    }

    // A new improvised row cannot consume a slot promised to a queued reply.
    // At most 27 reserved bars plus one eight-bar submission.
    fn room_for(&self, bars: &[[Step; 16]]) -> bool {
        if self.output.recorder.is_none() {
            return true;
        }
        let mut unique = [None; 35];
        let mut count = 0;
        for steps in self.answers.iter().flatten().map(|a| &a.steps).chain(bars) {
            if self.slot(steps).is_none() && !unique[..count].contains(&Some(steps)) {
                unique[count] = Some(steps);
                count += 1;
            }
        }
        self.score.patterns().len() + self.added.len() + count <= 64
    }
    /// Append without moving the audio cursor. Validate even an early exit
    /// after every bar so cancelling can always return to the human line.
    pub fn answer(&mut self, slot: u8, bars: &[[Step; 16]]) -> Result<(), Error> {
        if self.score.locked() {
            return Err(Error::Locked);
        }
        if self.output.replay.is_some()
            || (self.output.recorder.is_some() && self.score.revision() == u64::MAX)
            || self.stopping
            || self.pending.is_some()
            || self.latched.is_some()
        {
            return Err(Error::Range("human control has priority"));
        }
        let start = self
            .answers
            .iter()
            .rposition(Option::is_some)
            .map_or(usize::from(self.playing.is_some()), |i| i + 2);
        // During a build, reserve the drop for the first available answer.
        // Never shift an existing cue or strand a reply past the end.
        let phase = self.bar % 4;
        let wait = 3 - phase;
        let start = if self.building()
            && self.answers.iter().all(Option::is_none)
            && self.bar() + wait + bars.len() <= self.base.len()
        {
            start.max(wait)
        } else {
            start
        };
        if !(1..=3).contains(&slot)
            || !(1..=8).contains(&bars.len())
            || self.answer_count() >= 3
            || start + bars.len() > self.answers.len()
            || self.bar() + start + bars.len() > self.base.len()
        {
            return Err(Error::Range("answer queue full or too few bars"));
        }
        let mut slide = if start == 0 {
            self.outgoing()
        } else {
            self.score.patterns()[self.order[self.bar + start] - 1]
                .outgoing_slide()
                .is_some()
        };
        for (i, &steps) in bars.iter().enumerate() {
            crate::score::validate_steps(&steps, i)?;
            if slide && !matches!(steps[0], Step::Note { .. }) {
                return Err(Error::Range("answer entrance needs a note"));
            }
            slide = Pattern {
                steps,
                cutoff_hz: 100,
            }
            .outgoing_slide()
            .is_some();
            let exit = (self.bar() + start + i + 1) % self.order.len();
            if slide
                && !matches!(
                    self.score.patterns()[self.order[exit] - 1].steps[0],
                    Step::Note { .. }
                )
            {
                return Err(Error::Range("unsafe answer exit"));
            }
        }
        if !self.room_for(bars) {
            return Err(Error::Range("not enough recording slots"));
        }
        for (i, &steps) in bars.iter().enumerate() {
            self.answers[start + i] = Some(AnswerBar {
                steps,
                slot,
                offset: i as u8,
            });
        }
        Ok(())
    }

    pub fn stop(&mut self) {
        self.cancel();
        self.stopping = true;
        self.panel.stop();
    }

    // Fill is temporary, including when another pad is latched. Returning
    // to the chain keeps the timeline position, even after several repeats.
    fn proposed(&self, cue: Cue, i: usize) -> usize {
        if i <= self.bar {
            return self.order[i];
        }
        match cue {
            Cue::Latch(p) => p,
            Cue::Return => self.base[i],
            Cue::Fill(p) if i == self.bar + 1 => p,
            Cue::Fill(_) => self.order[i],
        }
    }

    /// Reject an impossible entrance, exit or loop seam before replacing
    /// the queued cue. A command on an exact boundary precedes its first sample.
    pub fn queue(&mut self, cue: Cue) -> Result<(), Error> {
        if self.score.locked() {
            return Err(Error::Locked);
        }
        if self.score.revision() == u64::MAX {
            return Err(Error::Range("revision overflow"));
        }
        if self.output.replay.is_some() || self.stopping || self.bar() >= self.base.len() {
            return Err(Error::Range("no available downbeat"));
        }
        self.score
            .check_order(self.base.len(), |i| self.proposed(cue, i))?;
        if (self.playing.is_some() || self.evolved.is_some())
            && self.outgoing()
            && !matches!(
                self.score.patterns()[self.proposed(cue, self.bar + 1) - 1].steps[0],
                Step::Note { .. }
            )
        {
            return Err(Error::Range("manual cue needs a note"));
        }
        // A Fill is a one-bar call in Live Evolve. A latch or return always
        // hands the entire line back to the player.
        if matches!(cue, Cue::Fill(_)) && self.evolving() {
            self.answers.fill(None);
        } else {
            self.cut_answers();
        }
        self.pending = Some(cue);
        Ok(())
    }

    fn slot(&self, steps: &[Step; 16]) -> Option<usize> {
        let bank = self.score.patterns();
        bank.iter()
            .position(|p| &p.steps == steps)
            .map(|i| i + 1)
            .or_else(|| {
                self.added
                    .iter()
                    .position(|s| s == steps)
                    .map(|i| bank.len() + i + 1)
            })
    }

    fn advance(&mut self) {
        let legato = self.outgoing();
        let call = self.close_call();
        self.recover_silence(call.as_ref().map(|c| &c.played));
        self.playing = self.answers[0];
        if self.answers.iter().any(Option::is_some) {
            self.answers.copy_within(1.., 0);
            *self.answers.last_mut().unwrap() = None;
        }
        let next = self.bar + 1;
        self.human_fill = matches!(self.pending, Some(Cue::Fill(_)));
        if let Some(cue) = self.pending.take() {
            match cue {
                Cue::Fill(p) => self.order[next] = p,
                Cue::Latch(p) => {
                    self.order[next..].fill(p);
                    self.latched = Some(p);
                }
                Cue::Return => {
                    self.order[next..].copy_from_slice(&self.base[next..]);
                    self.latched = None;
                }
            }
        }
        self.bar = next;
        self.evolved = None;
        self.bank_limited = false;
        if self.midi.is_some() {
            self.exchange_bar(call, legato);
        }
        if self.playing.is_none()
            && self.evolved.is_none()
            && !self.human_fill
            && !self.bank_limited
            && self.evolving()
        {
            self.evolve_bar(legato);
        }
        let temporary;
        let pattern = if let Some(steps) = self.playing.map(|a| a.steps).or(self.evolved) {
            if self.output.recorder.is_some() {
                let slot = self.slot(&steps).unwrap_or_else(|| {
                    self.added.push(steps);
                    self.score.patterns().len() + self.added.len()
                });
                self.played[next] = slot;
            }
            temporary = Pattern {
                steps,
                cutoff_hz: 100,
            };
            &temporary
        } else {
            &self.score.patterns()[self.pattern() - 1]
        };
        self.output
            .solo
            .downbeat(&self.score, next, pattern, legato);
    }

    pub fn fill(&mut self, mut samples: &mut [f32]) {
        while !samples.is_empty() && !self.finished() {
            if self.stopping || self.output.replay.is_some() {
                self.output.render_block(samples);
                if self.output.replay.is_some() {
                    let last = self.position().saturating_sub(1);
                    self.bar = self
                        .panel
                        .boundaries
                        .partition_point(|&f| f <= last)
                        .saturating_sub(1)
                        / 16;
                }
                return;
            }
            let boundary = self
                .panel
                .boundaries
                .get((self.bar + 1) * 16)
                .copied()
                .unwrap_or(self.frames());
            if boundary == self.position() {
                self.advance();
                continue;
            }
            let (boundary, targets) = if self.conductor.is_some() {
                self.guidance(boundary)
            } else {
                (boundary, [None; 5])
            };
            let n = samples.len().min((boundary - self.position()) as usize);
            let (part, rest) = samples.split_at_mut(n);
            self.output.render_guided(part, targets);
            samples = rest;
        }
        samples.fill(0.);
    }

    /// This may allocate. Call from the control side after the final block.
    pub fn take(&mut self) -> Result<Take, Error> {
        if !self.finished() {
            return Err(Error::Range("no completed recording"));
        }
        if let Some(p) = self.output.replay.as_mut().and_then(|r| r.punch.take()) {
            return p.finish();
        }
        for (slot, &played) in self.order.iter_mut().zip(&self.played) {
            if played != 0 {
                *slot = played
            }
        }
        self.panel
            .take()
            .ok_or(Error::Range("no completed recording"))??
            .with_order(&self.order, &self.added)
    }
}
