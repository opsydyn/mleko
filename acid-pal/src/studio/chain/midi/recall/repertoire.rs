//! Saved figures have separate variation cycles. A question only invites a
//! response on the very next bar. Nothing enters the manual answer queue.
use super::{Error, Kind, Motif, Personality, Pick, Row, Step, same_motif, validate_seed};
use crate::studio::chain::activity;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(usize)]
pub(super) enum Part {
    Idle,
    Call,
    Answer,
    Breakdown,
    Peak,
    Return,
}

pub(super) struct Repertoire {
    figures: [Motif; 4],
    count: usize,
    selected: usize,
    part: Part,
    answer_due: bool,
}

impl Repertoire {
    pub(super) fn new(figures: &[(usize, Row)]) -> Result<Self, Error> {
        if !(2..=4).contains(&figures.len()) {
            return Err(Error::Range("repertoire needs two to four figures"));
        }
        for (i, (source, row)) in figures.iter().enumerate() {
            validate_seed(*source, row)?;
            if figures[..i].iter().any(|(_, old)| same_motif(old, row)) {
                return Err(Error::Range("repertoire needs distinct figures"));
            }
        }
        Ok(Self {
            figures: std::array::from_fn(|i| {
                let &(first, row) = figures.get(i).unwrap_or(&figures[0]);
                Motif {
                    first,
                    row,
                    last: 0,
                    votes: 0,
                    next: Kind::Literal,
                }
            }),
            count: figures.len(),
            selected: 0,
            part: Part::Idle,
            answer_due: false,
        })
    }

    pub(super) fn status(&self) -> [usize; 4] {
        let partner = match self.part {
            Part::Call => 2,
            Part::Answer => 1,
            _ => 0,
        };
        [self.count, self.selected + 1, self.part as usize, partner]
    }

    pub(super) fn selected(&self) -> &Motif {
        &self.figures[self.selected]
    }

    pub(super) fn downbeat(&mut self) {
        // If the answer is blocked, the next downbeat observes Idle and
        // discards it. Only a committed Call ever arms a response.
        self.answer_due = self.part == Part::Call;
        self.part = Part::Idle;
    }

    fn slot(&self, part: Part) -> usize {
        match part {
            Part::Call | Part::Return => 0,
            Part::Answer => 1,
            Part::Breakdown | Part::Peak if self.count == 4 => {
                let third_is_heavier =
                    activity(&self.figures[2].row) > activity(&self.figures[3].row);
                2 + usize::from(third_is_heavier != (part == Part::Peak))
            }
            Part::Breakdown if self.count == 3 => 2,
            // With only a duo, use the lighter figure for the breakdown.
            // A trio still gives the peak to the busier of its two leads.
            Part::Breakdown | Part::Peak => {
                let busier =
                    usize::from(activity(&self.figures[1].row) > activity(&self.figures[0].row));
                if part == Part::Peak {
                    busier
                } else {
                    1 - busier
                }
            }
            Part::Idle => unreachable!("idle has no launch"),
        }
    }

    pub(super) fn answer(&self, voice: Personality) -> Row {
        let reply = &self.figures[1];
        reply.next.render(reply.row, voice)
    }

    pub(super) fn due(&self, bar: usize, reason: usize, voice: Personality) -> Option<(Pick, Row)> {
        let part = if self.answer_due {
            Part::Answer
        } else if !(bar - 1).is_multiple_of(4) || reason <= 1 {
            return None;
        } else if reason == 4 {
            Part::Breakdown
        } else if reason == 5 {
            Part::Return
        } else if voice == Personality::PeakTime {
            Part::Peak
        } else {
            Part::Call
        };
        let motif = &self.figures[self.slot(part)];
        let row = match part {
            Part::Return => motif.row,
            Part::Breakdown => fragment(motif.row),
            Part::Peak | Part::Call | Part::Answer => motif.next.render(motif.row, voice),
            Part::Idle => unreachable!("idle has no launch"),
        };
        Some((
            Pick {
                source: motif.first,
                part,
            },
            row,
        ))
    }

    pub(super) fn launch(&mut self, part: Part, develop: bool) -> Kind {
        self.selected = self.slot(part);
        self.part = part;
        if !develop || matches!(part, Part::Breakdown | Part::Return) {
            return Kind::Literal;
        }
        let variation = &mut self.figures[self.selected].next;
        std::mem::replace(variation, variation.next())
    }
}

// Two notes on the original grid with at least twelve silent cells. Preserve
// a short glide within the fragment. Longer chains release before the gap.
fn fragment(source: Row) -> Row {
    let mut notes = source
        .iter()
        .enumerate()
        .filter_map(|(i, s)| matches!(s, Step::Note { .. }).then_some(i));
    let first = notes.next().expect("validated first attack");
    let second = notes.next().expect("validated second attack");
    let mut row = [Step::Rest; 16];
    for i in [first, second] {
        let Step::Note {
            pitch,
            gate,
            accent,
            slide,
        } = source[i]
        else {
            unreachable!()
        };
        let connect = i == first && slide && second - first <= 3;
        if connect {
            row[first + 1..second].fill(Step::Tie);
        }
        row[i] = Step::Note {
            pitch,
            gate: if connect { gate } else { gate.min(5) },
            accent: accent && i == first,
            slide: connect,
        };
    }
    row
}
