//! Thin a Direct answer in place. Keep the personality's pitches, timing and
//! accent choices. The only extra memory is rhythm and the held-key state.
use super::{Row, Step};

pub(super) fn occupied(row: &Row) -> u16 {
    row.iter().enumerate().fold(0, |mask, (i, cell)| {
        mask | (u16::from(*cell != Step::Rest) << i)
    })
}

#[derive(Default)]
pub(super) struct Space {
    recent: [u16; 2],
    held: bool,
    pub(super) saved: usize,
}

impl Space {
    pub(super) fn release(&mut self) {
        self.held = false;
    }

    pub(super) fn downbeat(&mut self, held: bool) -> bool {
        self.saved = 0;
        let sustained = self.held && held;
        self.held = held;
        sustained
    }

    pub(super) fn shape(&mut self, call: &Row, answer: &mut Row) -> usize {
        let played = occupied(call);
        // Allow a recurring figure to return even if the player just varied
        // it. A single older occurrence never claims a gap on its own.
        let repeated = self.recent[0] & self.recent[1];
        self.recent = [self.recent[1], played];
        let reserved = played | repeated | if self.held { 0b1111 } else { 0 };
        let (budget, gate_limit) = match played.count_ones() {
            0..=4 => (6, 11),
            5..=8 => (3, 8),
            9..=12 => (2, 6),
            _ => (1, 4),
        };

        // Take the first available accent, then favour attacks far from
        // the notes already kept so both halves of a phrase can speak.
        let mut keep = 0u16;
        for _ in 0..budget {
            let best = (0..16)
                .rev()
                .filter(|&i| (reserved | keep) & (1 << i) == 0)
                .filter(|&i| matches!(answer[i], Step::Note { .. }))
                .max_by_key(|&i| {
                    let around = keep.rotate_right(i as u32);
                    let distance = around.trailing_zeros().min(around.leading_zeros() + 1);
                    let accent = matches!(answer[i], Step::Note { accent: true, .. });
                    (distance, accent)
                });
            let Some(i) = best else { break };
            keep |= 1 << i;
        }

        let before = occupied(answer);
        // Direct uses adjacent slide destinations and single-cell ties.
        // Break a cropped slide at its source and never orphan a tie.
        for (i, cell) in answer.iter_mut().enumerate() {
            match cell {
                Step::Note { gate, slide, .. } if keep & (1 << i) != 0 => {
                    *gate = (*gate).min(gate_limit);
                    *slide &= keep & (2u16 << i) != 0;
                }
                Step::Tie
                    if keep << 1 & (1 << i) != 0 && reserved & (1 << i) == 0 && gate_limit > 6 => {}
                _ => *cell = Step::Rest,
            }
        }
        (before & !occupied(answer)).count_ones() as usize
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        score::{Pattern, proposal::Personality::*, validate_steps},
        studio::chain::midi::style::Style,
    };

    const NOTE: Step = Step::Note {
        pitch: 41,
        accent: false,
        gate: 11,
        slide: false,
    };

    #[test]
    fn repeated_phrasing_protects_even_the_tied_cells_for_one_more_call() {
        let mut motif = [Step::Rest; 16];
        motif[3] = NOTE;
        motif[4] = Step::Tie;
        let mut answer = [Step::Rest; 16];
        answer[4] = NOTE;
        answer[5] = Step::Tie;
        answer[8] = NOTE;
        let mut changed = [Step::Rest; 16];
        changed[1] = NOTE;
        let mut space = Space::default();
        for _ in 0..2 {
            let mut proposed = answer;
            space.shape(&motif, &mut proposed);
        }
        let mut shaped = answer;
        assert_eq!(space.shape(&changed, &mut shaped), 2);
        assert_eq!(occupied(&shaped), 1 << 8);
        assert_eq!(space.shape(&changed, &mut answer), 0);
    }

    #[test]
    fn all_occupancy_masks_leave_valid_exits_across_personalities() {
        let mut style = Style::default();
        for mask in 1..=u16::MAX {
            let call = std::array::from_fn(|i| {
                if mask & (1 << i) == 0 {
                    Step::Rest
                } else if i % 2 == 1 && mask & (1 << (i - 1)) != 0 {
                    Step::Tie
                } else {
                    NOTE
                }
            });
            style.learn(&call);
            for voice in [Hypnotic, Industrial, Psychedelic, PeakTime] {
                let mut row = style.response(&call, voice);
                let before = occupied(&row);
                let saved = Space::default().shape(&call, &mut row);
                let after = occupied(&row);
                assert_eq!(after & (mask | !before), 0);
                assert_eq!(saved, (before ^ after).count_ones() as usize);
                validate_steps(&row, 0).unwrap();
                let pattern = Pattern {
                    steps: row,
                    cutoff_hz: 100,
                };
                assert!(pattern.outgoing_slide().is_none());
            }
        }
    }
}
