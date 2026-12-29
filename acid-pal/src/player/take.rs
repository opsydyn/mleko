//! Knob automation lives on the render clock. The UI never timestamps a move.
use super::{FADE, Lane, Player};
use crate::score::Error;

// More than five simultaneous lanes at 60 Hz for the whole performance.
// Reserve and touch the pages during init. Never grow storage during playback.
pub const CAPACITY: usize = 32768;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
#[repr(u32)]
pub enum Mode {
    #[default]
    Live,
    Record,
    Replay,
}

#[derive(Clone, Copy, Default, Debug)]
pub struct Move {
    pub frame: u32,
    pub index: usize,
    pub value: Option<f64>,
}

pub(super) struct Take {
    pub mode: Mode,
    pub armed: Mode,
    pub bar: usize,
    pub start: u32,
    pub end: u32,
    played: u32,
    pub initial: [Option<f64>; 5],
    moves: Box<[Move]>,
    count: usize,
    cursor: usize,
    override_mask: u8,
    pub full: bool,
}

impl Take {
    pub fn new() -> Self {
        Self {
            mode: Mode::Live,
            armed: Mode::Live,
            bar: 0,
            start: 0,
            end: 0,
            played: 0,
            initial: [None; 5],
            moves: vec![Move::default(); CAPACITY].into_boxed_slice(),
            count: 0,
            cursor: 0,
            override_mask: 0,
            full: false,
        }
    }

    pub fn write(&mut self, change: Move) -> bool {
        // At most one target per knob at a given sample. A burst of messages
        // cannot make replay take unbounded work at that sample.
        for previous in self.moves[..self.count].iter_mut().rev() {
            if previous.frame != change.frame {
                break;
            }
            if previous.index == change.index {
                *previous = change;
                return true;
            }
        }
        if self.count == CAPACITY {
            return false;
        }
        self.moves[self.count] = change;
        self.count += 1;
        true
    }
}

impl Player {
    pub(super) fn use_steps_take(&mut self, steps: bool) {
        if self.in_steps != steps {
            std::mem::swap(&mut self.take, &mut self.spare_take);
            self.in_steps = steps;
        }
    }

    pub fn mode(&self) -> Mode {
        if self.take.armed != Mode::Live {
            self.take.armed
        } else {
            self.take.mode
        }
    }
    pub fn moves(&self) -> &[Move] {
        &self.take.moves[..self.take.count]
    }
    pub fn take_frames(&self) -> u32 {
        self.take.end - self.take.start
    }
    /// Observed frames for the current or most recent pass. Steps rewinds
    /// the position display on completion. Never infer progress from length.
    pub fn take_progress(&self) -> u32 {
        if self.take.mode == Mode::Live {
            self.take.played
        } else {
            self.frame - self.take.start
        }
    }
    pub fn held(&self, i: usize) -> Option<f64> {
        self.controls[i].external
    }

    pub fn record(&mut self) {
        if self.in_steps {
            let _ = self.steps_take(Mode::Record);
            return;
        }
        let bar = if self.repeat.short() {
            self.loop_start
        } else if self.frame == self.end {
            0
        } else {
            self.current_bar()
        };
        self.request_take(bar, Mode::Record);
    }

    pub fn replay(&mut self) -> bool {
        if self.in_steps {
            return self.steps_take(Mode::Replay).is_ok();
        }
        if self.take_frames() == 0 || self.mode() == Mode::Record {
            return false;
        }
        self.request_take(self.take.bar, Mode::Replay);
        true
    }

    fn request_take(&mut self, bar: usize, mode: Mode) {
        self.grid.armed = false;
        self.take.armed = mode;
        self.running = true;
        self.seek(bar);
    }

    pub(super) fn enter_take(&mut self, bar: usize) {
        let mode = std::mem::take(&mut self.take.armed);
        self.take.mode = mode;
        if mode == Mode::Live {
            return;
        }
        self.take.played = 0;
        self.take.cursor = 0;
        self.take.override_mask = 0;
        if mode == Mode::Record {
            self.take.initial = self.controls.map(|lane| lane.external);
            self.take.count = 0;
            self.take.full = false;
            self.take.bar = bar;
            self.take.start = self.frame;
            self.take.end = self.frame;
        } else if !self.in_steps {
            self.loop_end = self.take.end;
        }
        self.controls = [Lane::default(); 5];
        for (i, value) in self.take.initial.into_iter().enumerate() {
            self.apply_control(i, value, 0)
                .expect("validated initial setting");
        }
    }

    pub(super) fn leave_take(&mut self) {
        self.take.played = self.take_progress();
        if self.take.mode == Mode::Record {
            self.take.end = self.frame;
            while self.take.count > 0 && self.take.moves[self.take.count - 1].frame >= self.frame {
                self.take.count -= 1;
            }
        }
        self.take.mode = Mode::Live;
        self.take.armed = Mode::Live;
    }

    pub(super) fn automation(&mut self) {
        if self.take.mode != Mode::Replay {
            return;
        }
        while self.take.cursor < self.take.count {
            let m = self.take.moves[self.take.cursor];
            if m.frame != self.frame {
                break;
            }
            self.take.cursor += 1;
            if self.take.override_mask & (1 << m.index) == 0 {
                self.apply_control(m.index, m.value, FADE)
                    .expect("validated move");
            }
        }
    }

    pub fn set(&mut self, index: usize, value: Option<f64>) -> Result<(), Error> {
        self.apply_control(index, value, if self.running { FADE } else { 0 })?;
        match self.take.mode {
            Mode::Replay => self.take.override_mask |= 1 << index,
            Mode::Record => {
                if !self.take.write(Move {
                    frame: self.frame,
                    index,
                    value,
                }) {
                    self.take.full = true;
                    self.leave_take();
                }
            }
            Mode::Live => {}
        }
        Ok(())
    }

    /// Offline import. Check the entire take before replacing the previous one.
    pub fn load_take(
        &mut self,
        bar: usize,
        frames: u32,
        initial: [Option<f64>; 5],
        changes: &[Move],
    ) -> Result<(), Error> {
        let invalid = Error::Range("Pressure take");
        if self.running
            || self.gain.value != 0.
            || bar >= self.bars()
            || frames == 0
            || (self.in_steps && (bar != 0 || !self.valid_steps_length(frames)))
            || changes.len() > CAPACITY
        {
            return Err(invalid);
        }
        let start = self.downbeat(bar);
        if frames > self.end - start {
            return Err(invalid);
        }
        for (i, value) in initial.into_iter().enumerate() {
            Self::validated(i, value)?;
        }
        let mut last = start;
        for m in changes {
            if m.frame < last || m.frame >= start + frames {
                return Err(invalid);
            }
            Self::validated(m.index, m.value)?;
            last = m.frame;
        }
        if self.take.mode == Mode::Replay {
            self.leave_take();
            if !self.in_steps {
                self.set_region(self.current_bar());
            }
        }
        self.take.bar = bar;
        self.take.start = start;
        self.take.end = start + frames;
        self.take.played = 0;
        self.take.initial = initial;
        self.take.count = 0;
        self.take.full = false;
        for m in changes {
            self.take.write(*m);
        }
        Ok(())
    }
}
