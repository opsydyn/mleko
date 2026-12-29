//! Scratch bar, eight pattern slots and bar-quantised launches. Cells are sampled
//! at their score boundaries. Editing a sounding note cannot restart it.
use super::{BAR, Mode, Player};
use crate::{
    clock::{Action, Plan, boundary},
    score::{Error, Step},
};

pub(super) const MAX_CHAIN: usize = 16;
const SLOTS: usize = 8;

#[derive(Clone, Copy)]
struct Sequence {
    slots: [u8; MAX_CHAIN],
    length: usize,
    position: usize,
}

impl Sequence {
    const SCRATCH: Self = Self {
        slots: [0; MAX_CHAIN],
        length: 1,
        position: 0,
    };

    fn current(&self) -> usize {
        self.slots[self.position] as usize
    }
}

pub(super) struct Grid {
    cells: [[Step; 16]; SLOTS + 1],
    outgoing: Option<[Step; 16]>,
    sequence: Sequence,
    pending: Option<Sequence>,
    seam_gate: bool,
    // A finite performance counts frames from zero across bar boundaries.
    // Ordinary edits retain the displayed score bar and wrap indefinitely.
    pub limit: Option<u32>,
    pub active: bool,
    pub armed: bool,
    origin: u64,
    offset: u64,
    swing: u8,
    boundaries: [u32; 17],
    next: usize,
    linked: bool,
    off: u32,
}

impl Grid {
    pub fn new(swing: u8) -> Self {
        Self {
            cells: [[Step::Rest; 16]; SLOTS + 1],
            outgoing: None,
            sequence: Sequence::SCRATCH,
            pending: None,
            seam_gate: false,
            limit: None,
            active: false,
            armed: false,
            origin: 0,
            offset: 0,
            swing,
            boundaries: [0; 17],
            next: 0,
            linked: false,
            off: u32::MAX,
        }
    }

    pub fn start(&mut self, plan: &Plan, bar: usize, mode: Mode, frames: u32) -> u32 {
        self.sequence = self.pending.take().unwrap_or(Sequence::SCRATCH);
        self.active = true;
        self.armed = false;
        self.limit = match mode {
            Mode::Record => Some(plan.frame(self.sequence.length as u64 * BAR) as u32),
            Mode::Replay => Some(frames),
            Mode::Live => None,
        };
        self.origin = if self.limit.is_some() {
            0
        } else {
            bar as u64 * BAR
        };
        self.off = u32::MAX;
        self.linked = false;
        self.schedule(plan, plan.frame(self.origin) as u32)
    }

    // Round absolute ticks on every pass. At 142 BPM a bar is 81,126.76
    // samples, so reusing a rounded bar length would slowly change the tempo.
    fn schedule(&mut self, plan: &Plan, start: u32) -> u32 {
        self.outgoing = None;
        self.next = 0;
        self.offset = plan.frame(self.origin) - u64::from(start);
        self.boundaries = std::array::from_fn(|i| {
            (plan.frame(self.origin + boundary(i, self.swing)) - self.offset) as u32
        });
        self.boundaries[16]
    }

    fn next_sequence(&self) -> Sequence {
        self.pending.unwrap_or_else(|| {
            let mut seq = self.sequence;
            seq.position = (seq.position + 1) % seq.length;
            seq
        })
    }

    pub fn rewind_order(&mut self) {
        self.sequence.position = 0;
        self.pending = Some(self.sequence);
    }

    pub fn cancel_pending(&mut self) {
        self.pending = None;
    }

    pub fn wrap(&mut self, plan: &Plan) -> (u32, u32) {
        let start = if self.limit.is_some() {
            self.boundaries[16]
        } else {
            self.boundaries[0]
        };
        self.origin += BAR;
        self.sequence = self.next_sequence();
        self.pending = None;
        (start, self.schedule(plan, start))
    }

    pub fn event(&mut self, frame: u32, plan: &Plan) -> Option<Action> {
        if self.off == frame {
            self.off = u32::MAX;
            // The destination can change after a slide starts. Decide at
            // gate-off, while a normal release is still possible. A later
            // change to a rest releases on the downbeat. Never reopen a gate.
            if self.seam_gate
                // The final slide has no destination beyond a finite score.
                && (self.limit.is_none() || self.sequence.position + 1 < self.sequence.length)
                && matches!(
                    self.cells[self.next_sequence().current()][0],
                    Step::Note { .. }
                )
            {
                self.linked = true;
                return None;
            }
            self.linked = false;
            return Some(Action::Release);
        }
        if self.next == 16 || self.boundaries[self.next] != frame {
            return None;
        }
        let i = self.next;
        self.next += 1;
        let cells = self
            .outgoing
            .as_ref()
            .unwrap_or(&self.cells[self.sequence.current()]);
        match cells[i] {
            Step::Rest => {
                self.off = u32::MAX;
                self.linked = false;
                Some(Action::Release)
            }
            Step::Tie => None,
            Step::Note {
                pitch,
                accent,
                slide,
                gate,
            } => {
                let legato = self.linked;
                let ties = cells[i + 1..]
                    .iter()
                    .take_while(|step| matches!(step, Step::Tie))
                    .count();
                let last = i + ties;
                self.seam_gate = slide && last == 15;
                self.linked = slide && matches!(cells.get(last + 1), Some(Step::Note { .. }));
                self.off = if self.linked {
                    u32::MAX
                } else {
                    let tick = boundary(last, self.swing);
                    let gate_ticks = (boundary(last + 1, self.swing) - tick) * u64::from(gate) / 12;
                    // Use the plan's absolute tick mapping for note endings too.
                    (plan.frame(self.origin + tick + gate_ticks) - self.offset) as u32
                };
                Some(Action::Note {
                    pitch,
                    accent,
                    legato,
                })
            }
        }
    }
}

impl Player {
    pub fn edit_bar(&mut self, bar: usize) -> Result<(), Error> {
        if bar >= self.bars() {
            return Err(Error::Range("edit bar"));
        }
        self.leave_take();
        self.use_steps_take(true);
        self.grid.pending = Some(Sequence::SCRATCH);
        self.grid.armed = true;
        self.seek(bar);
        Ok(())
    }

    /// Arm at the next downbeat while running. When stopped, cue the
    /// first downbeat immediately. Bar zero in a take is always relative
    /// to the selected order, independent of the source patch's bar.
    pub fn steps_take(&mut self, mode: Mode) -> Result<(), Error> {
        if !self.in_steps || self.mode() == Mode::Record || mode == Mode::Live {
            return Err(Error::Range("steps transport"));
        }
        let mut order = self.grid.pending.unwrap_or(self.grid.sequence);
        order.position = 0;
        if mode == Mode::Replay
            && (self.take.bar != 0
                || self.take_frames() == 0
                || !self.valid_steps_length(self.take_frames()))
        {
            return Err(Error::Range("steps take length"));
        }
        let bar = self.pending_bar.unwrap_or(self.loop_start);
        let quantise = self.running
            && self.grid.active
            && self.grid.limit.is_none()
            && self.grid.next != 0
            && self.pending_bar.is_none();
        self.leave_take();
        self.grid.pending = Some(order);
        self.grid.armed = true;
        self.take.armed = mode;
        self.running = true;
        if quantise {
            self.pending_bar = Some(bar);
        } else {
            self.seek(bar);
        }
        Ok(())
    }

    pub fn steps_waiting(&self) -> bool {
        self.in_steps && self.take.armed != Mode::Live
    }

    pub fn edit_cell(
        &mut self,
        index: usize,
        pitch: i32,
        accent: bool,
        slide: bool,
        gate: u8,
    ) -> Result<(), Error> {
        self.pattern_cell(0, index, pitch, accent, slide, gate)
    }

    /// Slot zero is the scratch bar. Slot-addressed edits stay on the
    /// intended pattern even if a downbeat has passed since the last UI poll.
    pub fn pattern_cell(
        &mut self,
        slot: usize,
        index: usize,
        pitch: i32,
        accent: bool,
        slide: bool,
        gate: u8,
    ) -> Result<(), Error> {
        if self.in_steps && self.mode() != Mode::Live {
            return Err(Error::Range("steps take in progress"));
        }
        let step = match pitch {
            -1 if index > 0 => Step::Tie,
            0 => Step::Rest,
            12..=96 if (1..=11).contains(&gate) => Step::Note {
                pitch: pitch as u8,
                accent,
                slide,
                gate,
            },
            _ => return Err(Error::Range("pattern cell")),
        };
        *self
            .grid
            .cells
            .get_mut(slot)
            .ok_or(Error::Range("pattern slot"))?
            .get_mut(index)
            .ok_or(Error::Range("step index"))? = step;
        Ok(())
    }

    /// A full copy can replace the slot currently sounding. Keep its
    /// remaining notes intact until the next downbeat. Single-cell edits
    /// normally remain live. Further copies cannot replace this snapshot.
    pub fn begin_copy(&mut self, slot: usize) {
        if self.grid.active && self.running && self.grid.next > 0 && self.pattern_slot() == slot {
            self.grid.outgoing.get_or_insert(self.grid.cells[slot]);
        }
    }

    /// Atomically replace the queued order. A stopped launch cues the first
    /// cell. A running launch just changes the destination of the next wrap.
    pub fn launch(&mut self, order: &[u8]) -> Result<(), Error> {
        if order.is_empty()
            || order.len() > MAX_CHAIN
            || order.iter().any(|&slot| !(1..=SLOTS as u8).contains(&slot))
        {
            return Err(Error::Range("pattern order"));
        }
        let mut sequence = Sequence {
            length: order.len(),
            ..Sequence::SCRATCH
        };
        sequence.slots[..order.len()].copy_from_slice(order);
        self.queue_order(sequence)
    }

    /// Audition an unsaved variation using the same clock as a named slot.
    pub fn preview(&mut self) -> Result<(), Error> {
        self.queue_order(Sequence::SCRATCH)
    }

    fn queue_order(&mut self, sequence: Sequence) -> Result<(), Error> {
        if self.mode() != Mode::Live
            || (!self.grid.active && !self.grid.armed)
            || (self.pending_bar.is_some() && !self.grid.armed)
        {
            return Err(Error::Range("pattern transport"));
        }
        self.grid.pending = Some(sequence);
        if !self.grid.armed {
            if !self.running {
                self.grid.armed = true;
                self.seek(self.loop_start);
            } else if self.grid.next == 0 {
                // Already on a boundary, before its first sample.
                self.grid.sequence = sequence;
                self.grid.pending = None;
            }
        }
        Ok(())
    }

    pub(super) fn valid_steps_length(&self, frames: u32) -> bool {
        let order = self.grid.pending.unwrap_or(self.grid.sequence);
        u64::from(frames) <= self.plan.frame(order.length as u64 * BAR)
    }

    pub fn pattern_slot(&self) -> usize {
        self.grid.sequence.current()
    }

    pub fn queued_slot(&self) -> usize {
        self.grid.pending.as_ref().map_or(0, Sequence::current)
    }

    pub fn chain_position(&self) -> usize {
        self.grid.sequence.position
    }

    pub fn chain_length(&self) -> usize {
        self.grid.sequence.length
    }

    pub fn step_index(&self) -> usize {
        self.grid.next.saturating_sub(1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slides_cross_the_seam_without_tempo_drift() {
        let mut p = Player::new().unwrap();
        p.edit_cell(0, 41, false, false, 6).unwrap();
        p.edit_cell(15, 53, true, true, 6).unwrap();
        p.edit_bar(28).unwrap();
        let mut elapsed = 0;
        for pass in 0..1024 {
            let start = p.grid.boundaries[0];
            assert!(matches!(p.grid.event(start, &p.plan),
                Some(Action::Note { pitch: 41, legato, .. }) if legato == (pass > 0)));
            let off = p.grid.off;
            assert_eq!(p.grid.event(off, &p.plan), Some(Action::Release));
            for i in 1..16 {
                p.grid.event(p.grid.boundaries[i], &p.plan);
            }
            assert_eq!(p.grid.event(p.grid.off, &p.plan), None);
            assert!(p.grid.linked);
            elapsed += u64::from(p.grid.boundaries[16] - start);
            p.grid.wrap(&p.plan);
            assert_eq!(elapsed, p.plan.frame((29 + pass) * BAR) - u64::from(start));
        }
    }

    #[test]
    fn order_loops_on_absolute_ticks_and_only_last_valid_request_wins() {
        let mut p = Player::fitted_comparison().unwrap();
        assert!(p.launch(&[1]).is_err());
        assert!(p.pattern_cell(9, 0, 38, true, false, 7).is_err());
        p.edit_bar(47).unwrap();
        p.launch(&[8, 8, 3]).unwrap();
        p.play(true);
        for pass in 0..1024 {
            assert_eq!(p.pattern_slot(), [8, 8, 3][pass % 3]);
            assert_eq!(p.chain_position(), pass % 3);
            let start = p.grid.boundaries[0];
            let end = p.grid.boundaries[16];
            let tick = (47 + pass as u64) * BAR;
            assert_eq!(
                u64::from(end - start),
                p.plan.frame(tick + BAR) - p.plan.frame(tick)
            );
            p.grid.wrap(&p.plan);
        }
        p.grid.event(p.grid.boundaries[0], &p.plan);
        p.launch(&[2]).unwrap();
        p.launch(&[7, 1]).unwrap();
        for order in [&[][..], &[9], &[0], &[4; 17]] {
            assert!(p.launch(order).is_err());
        }
        assert_eq!(p.queued_slot(), 7);
        assert_eq!(p.chain_length(), 3);
        p.grid.wrap(&p.plan);
        assert_eq!(
            (
                p.pattern_slot(),
                p.chain_length(),
                p.chain_position(),
                p.queued_slot()
            ),
            (7, 2, 0, 0)
        );
    }

    #[test]
    fn tied_slide_respects_destination_and_late_launch_cannot_reopen_gate() {
        for (before_gate, after_gate) in [(2, 2), (3, 2), (2, 3), (3, 3)] {
            let mut p = Player::fitted_comparison().unwrap();
            p.pattern_cell(1, 14, 38, false, true, 4).unwrap();
            p.pattern_cell(1, 15, -1, false, false, 7).unwrap();
            p.pattern_cell(2, 0, 50, true, false, 7).unwrap();
            p.edit_bar(28).unwrap();
            p.launch(&[1]).unwrap();
            p.play(true);
            for i in 0..16 {
                p.grid.event(p.grid.boundaries[i], &p.plan);
            }
            p.launch(&[before_gate]).unwrap();
            assert_eq!(
                p.grid.event(p.grid.off, &p.plan),
                (before_gate == 3).then_some(Action::Release)
            );
            p.launch(&[after_gate]).unwrap();
            p.grid.wrap(&p.plan);
            let first = p.grid.event(p.grid.boundaries[0], &p.plan);
            assert_eq!(
                first,
                Some(if after_gate == 3 {
                    Action::Release
                } else {
                    Action::Note {
                        pitch: 50,
                        accent: true,
                        legato: before_gate == 2,
                    }
                })
            );
        }
    }
}
