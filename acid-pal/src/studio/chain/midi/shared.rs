//! A player can change the ending of a reply and hear that edit on a
//! later return of their original call. Only the current Jam owns this state.
use super::{Call, Memory, Phrase, Row, Step};

#[derive(Clone, Copy, Default)]
struct Line {
    times: [u8; 6],
    pitches: [u8; 6],
    len: usize,
}

impl Line {
    fn read(row: &Row) -> Option<Self> {
        let mut line = Self::default();
        for (i, step) in row.iter().enumerate() {
            if let Step::Note { pitch, .. } = step {
                *line.times.get_mut(line.len)? = i as u8;
                line.pitches[line.len] = *pitch;
                line.len += 1;
            }
        }
        // Require a recognisable opening before interpreting the last note.
        (line.len >= 4
            && line.pitches[1..line.len - 1]
                .iter()
                .any(|&p| p != line.pitches[0]))
        .then_some(line)
    }

    // Ignore an overall delay and transposition. Allow one swung cell of
    // timing variation relative to the first attack. Only the tail can move.
    fn ending_change(self, other: Self) -> Option<i16> {
        if self.len != other.len {
            return None;
        }
        let shift = i16::from(other.pitches[0]) - i16::from(self.pitches[0]);
        let last = self.len - 1;
        for i in 1..=last {
            let a = self.times[i] - self.times[0];
            let b = other.times[i] - other.times[0];
            if a.abs_diff(b) > 1 {
                return None;
            }
            let delta = i16::from(other.pitches[i]) - i16::from(self.pitches[i]) - shift;
            if i == last {
                return Some(delta);
            }
            if delta != 0 {
                return None;
            }
        }
        None
    }
}

#[derive(Clone, Copy)]
struct Ending {
    call: Line,
    source: u8,
    delta: i16,
    bar: usize,
}

struct Offer {
    bar: usize,
    call: Line,
    heard: Line,
    source: u8,
    original: u8,
}

#[derive(Default)]
pub(super) struct Shared {
    offer: Option<Offer>,
    endings: [Option<Ending>; 4],
    playing: usize,
}

// A proposed row cannot invite a response or light the display until the
// chain accepts it. A manual cue, unsafe entrance or full bank can veto it.
#[derive(Default)]
pub(super) struct Turn {
    offer: Option<Offer>,
    playing: usize,
}

impl Shared {
    pub(super) fn status(&self) -> [usize; 2] {
        [self.endings[0].map_or(0, |e| e.bar), self.playing]
    }

    pub(super) fn interrupt(&mut self) {
        self.offer = None;
    }

    fn find(&self, call: Line) -> Option<usize> {
        self.endings
            .iter()
            .position(|e| e.is_some_and(|e| e.call.ending_change(call) == Some(0)))
    }

    pub(super) fn listen(&mut self, bar: usize, call: Option<&Call>, memory: &Memory) {
        self.playing = 0;
        let Some(offer) = self.offer.take() else {
            return;
        };
        // The player gets the bar immediately after the reply. A late
        // pickup during the reply can complete in that same window.
        if bar == offer.bar && !matches!(call.map(|c| &c.phrase), Some(Phrase::Complete(_))) {
            self.offer = Some(offer);
            return;
        }
        let Some(Call {
            phrase: Phrase::Complete(row),
            ..
        }) = call
        else {
            return;
        };
        let Some(answer) = Line::read(row) else {
            return;
        };
        if bar != offer.bar + 1 {
            return;
        }
        let Some(change) = offer.heard.ending_change(answer) else {
            return;
        };
        // A known human call takes precedence, even if a manual fill
        // blocked its first reply. Do not learn the inverse edit.
        if change == 0
            || self.find(answer).is_some()
            || memory
                .live_rows()
                .filter_map(Line::read)
                .any(|old| old.ending_change(answer) == Some(0))
        {
            return;
        }
        // Always measure from the unedited note, even on a second revision.
        let delta = i16::from(offer.heard.pitches[offer.heard.len - 1]) + change
            - i16::from(offer.original);
        let previous = self.find(offer.call);
        if delta == 0 {
            // The player undid this variation. Release its slot without
            // disturbing newer associations or displaying an inert edit.
            if let Some(i) = previous {
                self.endings[i] = None;
                self.endings[i..].rotate_left(1);
            }
            return;
        }
        let slot = previous.unwrap_or(self.endings.len() - 1);
        self.endings[..=slot].rotate_right(1);
        self.endings[0] = Some(Ending {
            call: offer.call,
            source: offer.source,
            delta,
            bar,
        });
    }

    pub(super) fn propose(
        &self,
        bar: usize,
        phrase: &Row,
        reply: &mut Row,
        sources: &[u8; 16],
    ) -> Turn {
        let mut turn = Turn::default();
        let Some(call) = Line::read(phrase) else {
            return turn;
        };
        let Some((last, original)) = reply.iter().enumerate().rev().find_map(|(i, s)| match s {
            Step::Note { pitch, .. } => Some((i, *pitch)),
            _ => None,
        }) else {
            return turn;
        };
        // Space has already removed reserved attacks. Map the player's
        // edit to its surviving source, even if the personality adds a
        // pickup, wraps the rhythm or doubles a note in another octave.
        if let Some(edit) = self.find(call).and_then(|i| self.endings[i])
            && let Some((_, Step::Note { pitch, .. })) =
                reply.iter_mut().enumerate().rev().find(|(i, step)| {
                    sources[*i] == edit.source && matches!(step, Step::Note { .. })
                })
            && let changed = i16::from(*pitch) + edit.delta
            && (12..=96).contains(&changed)
        {
            *pitch = changed as u8;
            turn.playing = edit.bar;
        }
        if let Some(heard) = Line::read(reply) {
            turn.offer = Some(Offer {
                bar,
                call,
                heard,
                source: sources[last],
                original,
            });
        }
        turn
    }

    pub(super) fn commit(&mut self, turn: Turn) {
        self.offer = turn.offer;
        self.playing = turn.playing;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(pitches: [u8; 4]) -> Row {
        let mut row = [Step::Rest; 16];
        for (i, pitch) in pitches.into_iter().enumerate() {
            row[i * 4] = Step::Note {
                pitch,
                accent: i == 1,
                slide: false,
                gate: 8,
            };
        }
        row
    }

    const SOURCES: [u8; 16] = [0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0];

    fn teach(m: &mut Shared, bar: usize, source: Row, answer: Row) {
        let mut heard = source;
        let turn = m.propose(bar, &source, &mut heard, &SOURCES);
        m.commit(turn);
        let call = Call {
            played: answer,
            phrase: Phrase::Complete(answer),
        };
        m.listen(bar + 1, Some(&call), &Memory::new(true));
    }

    #[test]
    fn revised_endings_do_not_accumulate_or_modify_a_cropped_or_out_of_range_reply() {
        let mut m = Shared::default();
        let source = row([36, 38, 39, 41]);
        teach(&mut m, 2, source, row([36, 38, 39, 43]));
        teach(&mut m, 6, source, row([36, 38, 39, 46]));
        assert_eq!(m.status(), [7, 0]);
        let mut shortened = source;
        shortened[12] = Step::Rest;
        let unchanged = shortened;
        let turn = m.propose(8, &source, &mut shortened, &SOURCES);
        assert_eq!(shortened, unchanged);
        assert_eq!(turn.playing, 0);
        let high = row([90, 92, 93, 95]);
        let mut reply = high;
        assert_eq!(m.propose(10, &high, &mut reply, &SOURCES).playing, 0);
        assert_eq!(reply, high);
        let mut reply = source;
        let turn = m.propose(12, &source, &mut reply, &SOURCES);
        assert_eq!(reply, row([36, 38, 39, 46]));
        assert_eq!(m.status(), [7, 0], "a proposal has not sounded");
        m.commit(turn);
        assert_eq!(m.status(), [7, 7]);
    }

    #[test]
    fn four_independent_edits_evict_the_oldest_without_crossing_between_motifs() {
        let mut m = Shared::default();
        for i in 0..5u8 {
            teach(
                &mut m,
                2 + 4 * usize::from(i),
                row([36, 38 + i, 44, 45]),
                row([36, 38 + i, 44, 46 + i]),
            );
        }
        for i in 0..5u8 {
            let source = row([36, 38 + i, 44, 45]);
            let mut answer = source;
            m.propose(22, &source, &mut answer, &SOURCES);
            assert_eq!(
                answer,
                if i == 0 {
                    source
                } else {
                    row([36, 38 + i, 44, 46 + i])
                }
            );
        }
    }

    #[test]
    fn playing_astras_original_ending_again_retires_the_edit() {
        let mut m = Shared::default();
        let source = row([36, 38, 39, 41]);
        // A different register makes this distinct from a restatement
        // of the original human call.
        let original = row([48, 38, 39, 41]);
        for (bar, ending) in [(2, 43), (6, 41)] {
            let mut heard = original;
            let turn = m.propose(bar, &source, &mut heard, &SOURCES);
            m.commit(turn);
            assert_eq!(
                heard,
                if bar == 2 {
                    original
                } else {
                    row([48, 38, 39, 43])
                }
            );
            let answer = row([48, 38, 39, ending]);
            m.listen(
                bar + 1,
                Some(&Call {
                    played: answer,
                    phrase: Phrase::Complete(answer),
                }),
                &Memory::new(true),
            );
        }
        assert_eq!(m.status(), [0, 0]);
    }
}
