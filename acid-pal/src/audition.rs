//! Offline listening windows retain the song's absolute sample clock. A short
//! silent lead-in initializes the voice without rendering an unbounded prefix.
use crate::{
    Transport,
    clock::{BAR, Plan},
    score::{Error, Score},
};
use serde::Serialize;
pub const RATE: u32 = 48_000;
pub const BUDGET: u64 = 120 * RATE as u64;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Window {
    pub first: usize,
    pub last: usize,
    pub warmup: u64,
    pub start: u64,
    pub end: u64,
}
impl Window {
    pub fn new(score: &Score, first: usize, last: usize) -> Result<Self, Error> {
        if first == 0 || last < first || last > score.bars() {
            return Err(Error::Range("audition bars"));
        }
        let plan = Plan::new(score, 1, RATE)?;
        let at = |b: usize| plan.frame(b as u64 * BAR);
        let start = at(first - 1);
        let end = at(last);
        let warmup = start - at(first.saturating_sub(2));
        if end - start + warmup > BUDGET {
            return Err(Error::Range(
                "audition exceeds two minutes including warmup",
            ));
        }
        Ok(Self {
            first,
            last,
            warmup,
            start,
            end,
        })
    }

    pub fn transport(&self, score: &Score) -> Result<Transport, Error> {
        let mut player = Transport::new(Plan::new(score, 1, RATE)?.with_evolution_voice());
        player.begin_at(self.first.saturating_sub(2))?;
        Ok(player)
    }
}

impl Transport {
    /// Called only on a fresh offline instance, never on a playing voice.
    pub(crate) fn begin_at(&mut self, bar: usize) -> Result<(), Error> {
        if bar == 0 {
            return Ok(());
        }
        let frame = self.plan.begin_at(bar)?;
        self.frame = frame;
        self.event = 0;
        Ok(())
    }
}
