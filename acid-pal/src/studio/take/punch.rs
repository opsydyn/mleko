//! Write a single recorded lane between absolute score boundaries. The same
//! moves drive monitoring and the new take. Merge only after playback.
use super::{CAPACITY, Error, Holds, Move, Plan, Prepared, Score, Solo, Take, control};
use crate::clock::BAR;

impl Take {
    fn span(&self, plan: &Plan, first: usize, last: usize) -> Result<(u64, u64), Error> {
        if self.score().locked() {
            return Err(Error::Locked);
        }
        if first == 0 || last < first || last > self.score().bars() {
            return Err(Error::Range("capture range"));
        }
        let start = plan.frame((first - 1) as u64 * BAR);
        let end = plan.frame(last as u64 * BAR);
        if end > self.stop_frame().unwrap_or(self.frames()) {
            return Err(Error::Range("selection ends after the recorded bars"));
        }
        Ok((start, end))
    }

    /// Project the last targets at each selected downbeat onto a new score.
    /// Released lanes follow the underlying written point. The full take
    /// remains the source for gestures between downbeats.
    pub fn to_score(&self, expected: u64, first: usize, last: usize) -> Result<Score, Error> {
        let plan = Plan::new(self.score(), 1, self.rate())?;
        self.span(&plan, first, last)?;
        let mut points = self.downbeat_holds(&plan);
        points[..first - 1].fill([None; 5]);
        points[last..].fill([None; 5]);
        self.score().captured_points(expected, self.wave(), &points)
    }

    pub(in crate::studio) fn downbeat_holds(&self, plan: &Plan) -> Vec<Holds> {
        let mut points = vec![[None; 5]; self.score().bars()];
        let mut held: Holds = [None; 5];
        let mut changes = self.document.moves.iter().peekable();
        for (i, point) in points.iter_mut().enumerate() {
            let frame = plan.frame(i as u64 * BAR);
            if self.stop_frame().is_some_and(|stop| frame >= stop) {
                break;
            }
            while let Some(m) = changes.next_if(|m| m.frame <= frame) {
                held[m.index] = m.value;
            }
            *point = held;
        }
        points
    }
}

pub(crate) struct Punch {
    source: Take,
    start: u64,
    end: u64,
    through: u64,
    lane: usize,
    staged: Option<Prepared>,
    restore: Option<Prepared>,
    edits: Vec<Move>,
    overflow: bool,
}

impl Punch {
    pub(crate) fn new(take: &Take, first: usize, last: usize, lane: usize) -> Result<Self, Error> {
        control::validated(lane, None, take.rate())?;
        let plan = Plan::new(take.score(), 1, take.rate())?;
        let (start, end) = take.span(&plan, first, last)?;
        let previous = take
            .document
            .moves
            .iter()
            .rev()
            .find(|m| m.index == lane && m.frame <= end);
        // A source event exactly at Out+1 already does the hand-back.
        let restore = if end < take.stop_frame().unwrap_or(take.frames())
            && previous.is_none_or(|m| m.frame < end)
        {
            let value = previous.and_then(|m| m.value);
            Some(Prepared {
                change: Move {
                    frame: end,
                    index: lane,
                    value,
                },
                coefficient: control::validated(lane, value, take.rate())?,
            })
        } else {
            None
        };
        let mut edits = vec![Move::default(); CAPACITY];
        edits.clear();
        Ok(Self {
            source: take.clone(),
            start,
            end,
            through: 0,
            lane,
            staged: None,
            restore,
            edits,
            overflow: false,
        })
    }

    pub(crate) fn stage(&mut self, index: usize, value: Option<f64>) -> Result<(), Error> {
        if index != self.lane || self.through >= self.end {
            return Err(Error::Range("inactive punch lane"));
        }
        let coefficient = control::validated(index, value, self.source.rate())?;
        // A release before any recorded touch cancels the staged turn.
        if self.edits.last().and_then(|m| m.value) == value {
            self.staged = None;
        } else {
            self.staged = Some(Prepared {
                change: Move {
                    frame: 0,
                    index,
                    value,
                },
                coefficient,
            });
        }
        Ok(())
    }

    pub(super) fn split(&mut self, at: u64, count: usize) -> usize {
        let next = if at < self.start {
            self.start
        } else if at < self.end {
            self.end
        } else {
            return count;
        };
        let n = count.min((next - at) as usize);
        self.through = at + n as u64;
        n
    }

    pub(super) fn apply(&mut self, solo: &mut Solo, at: u64) {
        if at >= self.start
            && at < self.end
            && let Some(mut item) = self.staged.take()
        {
            if self.edits.len() == CAPACITY {
                self.overflow = true;
                return;
            }
            item.change.frame = at;
            self.edits.push(item.change);
            solo.recorded(self.lane, item.change.value, item.coefficient);
        } else if at == self.end
            && !self.edits.is_empty()
            && let Some(item) = &self.restore
        {
            solo.recorded(self.lane, item.change.value, item.coefficient);
        }
    }

    pub(super) fn replaces(&self, m: Move) -> bool {
        m.index == self.lane
            && m.frame < self.end
            && self
                .edits
                .first()
                .is_some_and(|first| m.frame >= first.frame)
    }

    pub(crate) fn count(&self) -> usize {
        self.edits.len()
    }
    pub(crate) fn complete(&self) -> bool {
        self.through == self.end
    }

    pub(crate) fn finish(self) -> Result<Take, Error> {
        if !self.complete() {
            return Err(Error::Range("stopped before the end of the punch"));
        }
        if self.edits.is_empty() {
            return Err(Error::Range("no knob movement recorded"));
        }
        let retained = self
            .source
            .document
            .moves
            .iter()
            .filter(|&&m| !self.replaces(m))
            .count();
        if self.overflow
            || retained + self.edits.len() + usize::from(self.restore.is_some()) > CAPACITY
        {
            return Err(Error::Range("take exceeds 65536 control changes"));
        }
        let mut moves = Vec::with_capacity(retained + self.edits.len() + 1);
        moves.extend(
            self.source
                .document
                .moves
                .iter()
                .copied()
                .filter(|&m| !self.replaces(m)),
        );
        moves.extend(self.edits);
        if let Some(item) = self.restore {
            moves.push(item.change);
        }
        moves.sort_unstable_by_key(|m| (m.frame, m.index));
        let mut result = self.source;
        result.document.moves = moves;
        Ok(result)
    }
}
