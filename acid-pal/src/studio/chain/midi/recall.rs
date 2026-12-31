//! Only original human calls on the swung grid earn votes. A saved phrase
//! may supply the first return until two live statements establish a favourite.
mod develop;
mod repertoire;
use super::{Error, Row, Step};
use crate::score::{Pattern, proposal::Personality, same_motif, validate_steps};
use develop::Kind;
use repertoire::{Part, Repertoire};
use std::cmp::Reverse;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Pick {
    source: usize,
    part: Part,
}

impl Pick {
    fn solo(source: usize) -> Self {
        Self {
            source,
            part: Part::Idle,
        }
    }
}

struct Motif {
    first: usize,
    last: usize,
    votes: usize,
    row: Row,
    next: Kind,
}

#[derive(Default)]
pub(super) struct Memory {
    motifs: [Option<Motif>; 16],
    // The selected source is from a different performance. Its bar number
    // is a label only, never a timestamp or a key in the live collection.
    imported: Option<Motif>,
    repertoire: Option<Repertoire>,
    playing: usize,
    last_return: usize,
    returns: usize,
    develop: bool,
    variation: Kind,
    variations: usize,
}

fn distinctive(row: &Row) -> bool {
    let mut attacks = 0;
    let mut first = None;
    let mut movement = false;
    for step in row {
        if let Step::Note { pitch, .. } = step {
            attacks += 1;
            movement |= *first.get_or_insert(*pitch) != *pitch;
        }
    }
    attacks >= 3 && movement
}

fn validate_seed(source_bar: usize, row: &Row) -> Result<(), Error> {
    if !(1..=256).contains(&source_bar) {
        return Err(Error::Range("saved motif source bar (1–256)"));
    }
    validate_steps(row, source_bar - 1)?;
    let pattern = Pattern {
        steps: *row,
        cutoff_hz: 100,
    };
    if pattern.outgoing_slide().is_some() {
        return Err(Error::Range(
            "saved motif needs a slide landing inside the bar",
        ));
    }
    if !distinctive(row) {
        return Err(Error::Range(
            "saved motif needs three attacks and two pitches",
        ));
    }
    Ok(())
}

impl Memory {
    pub(super) fn new(develop: bool) -> Self {
        Self {
            develop,
            ..Self::default()
        }
    }

    pub(super) fn imported(&self) -> bool {
        self.imported.is_some() || self.repertoire.is_some()
    }

    pub(super) fn remember(&mut self, source_bar: usize, row: Row) -> Result<(), Error> {
        if self.favourite().is_some() {
            return Err(Error::Range("a favourite is already active"));
        }
        validate_seed(source_bar, &row)?;
        self.imported = Some(Motif {
            first: source_bar,
            last: 0,
            votes: 0,
            row,
            next: Kind::Literal,
        });
        Ok(())
    }

    pub(super) fn remember_set(&mut self, figures: &[(usize, Row)]) -> Result<(), Error> {
        if self.favourite().is_some() {
            return Err(Error::Range("a favourite is already active"));
        }
        self.repertoire = Some(Repertoire::new(figures)?);
        Ok(())
    }

    pub(super) fn repertoire_status(&self) -> [usize; 4] {
        self.repertoire.as_ref().map_or([0; 4], Repertoire::status)
    }

    // Only live statements count when deciding whether the musician is
    // returning to a familiar idea. Imported picks never vote here.
    pub(super) fn live_rows(&self) -> impl Iterator<Item = &Row> {
        self.motifs.iter().flatten().map(|m| &m.row)
    }

    pub(super) fn learn(&mut self, bar: usize, row: &Row) {
        if !distinctive(row) {
            return;
        }
        if let Some(found) = self
            .motifs
            .iter_mut()
            .flatten()
            .find(|m| same_motif(&m.row, row))
        {
            found.votes += 1;
            found.last = bar;
            // A second live statement wins, including a restatement of the
            // saved figure. Its original articulation and cycle are its own.
            self.imported = None;
            self.repertoire = None;
            return;
        }
        // Use empty slots first, then retire the least-supported gesture.
        // Recent human performances settle eviction ties, never our quotes.
        let slot = self
            .motifs
            .iter_mut()
            .min_by_key(|slot| slot.as_ref().map(|m| (m.votes, m.last)))
            .expect("fixed nonempty memory");
        *slot = Some(Motif {
            first: bar,
            last: bar,
            votes: 1,
            row: *row,
            next: Kind::Literal,
        });
    }

    fn favourite(&self) -> Option<&Motif> {
        self.motifs
            .iter()
            .flatten()
            .filter(|m| m.votes >= 2)
            .max_by_key(|m| (m.votes, Reverse(m.first)))
            .or(self.imported.as_ref())
            .or_else(|| self.repertoire.as_ref().map(Repertoire::selected))
    }

    pub(super) fn status(&self) -> [usize; 5] {
        let (bar, votes) = self.favourite().map_or((0, 0), |m| (m.first, m.votes));
        [1, bar, votes, self.playing, self.returns]
    }

    pub(super) fn development_status(&self) -> [usize; 3] {
        [
            usize::from(self.develop),
            self.variation as usize,
            self.variations,
        ]
    }

    pub(super) fn downbeat(&mut self) {
        self.playing = 0;
        self.variation = Kind::Literal;
        if let Some(set) = &mut self.repertoire {
            set.downbeat();
        }
    }

    pub(super) fn due(&self, bar: usize, reason: usize, voice: Personality) -> Option<(Pick, Row)> {
        if let Some(set) = &self.repertoire {
            return set.due(bar, reason, voice);
        }
        // Live Evolve reports Listen (1), Breakdown (4) and Recall (5).
        // The first phrase after a breakdown may start halfway through an
        // eight-bar group. Always leave four bars after a human restatement.
        let opening = (bar - 1).is_multiple_of(8) || reason == 5 && (bar - 1).is_multiple_of(4);
        if !opening || matches!(reason, 0 | 1 | 4) || bar < self.last_return + 8 {
            return None;
        }
        let motif = self.favourite()?;
        (bar >= motif.last + 4)
            .then(|| (Pick::solo(motif.first), motif.next.render(motif.row, voice)))
    }

    pub(super) fn partner(&self, pick: Pick, voice: Personality) -> Option<Row> {
        (pick.part == Part::Call).then(|| self.repertoire.as_ref().expect("set call").answer(voice))
    }

    pub(super) fn launched(&mut self, bar: usize, pick: Pick) {
        self.playing = pick.source;
        self.last_return = bar;
        self.returns += 1;
        if let Some(set) = &mut self.repertoire {
            self.variation = set.launch(pick.part, self.develop);
            self.variations += usize::from(self.variation != Kind::Literal);
            return;
        }
        // Progress belongs to the source. A newly favoured figure always
        // introduces itself literally, even late in the same performance.
        if self.develop
            && let Some(motif) = self.imported.as_mut().or_else(|| {
                self.motifs
                    .iter_mut()
                    .flatten()
                    .find(|m| m.first == pick.source)
            })
        {
            self.variation = motif.next;
            self.variations += usize::from(self.variation != Kind::Literal);
            motif.next = self.variation.next();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Personality::Hypnotic;

    fn phrase(pitches: &[u8]) -> Row {
        let mut row = [Step::Rest; 16];
        for (i, &pitch) in pitches.iter().enumerate() {
            row[i * 3] = Step::Note {
                pitch,
                gate: 5,
                accent: false,
                slide: false,
            };
        }
        row
    }

    #[test]
    fn require_both_rhythm_and_melody_before_recognising_a_transposition() {
        let mut memory = Memory::default();
        for pitches in [&[38, 45][..], &[42, 42, 42, 42]] {
            let call = phrase(pitches);
            memory.learn(1, &call);
            memory.learn(2, &call);
        }
        let original = phrase(&[79, 84, 81]);
        memory.learn(3, &original);
        memory.learn(4, &phrase(&[19, 24, 22]));
        let mut shifted = phrase(&[19, 24, 21]);
        shifted.rotate_right(1);
        memory.learn(5, &shifted);
        assert_eq!(memory.status(), [1, 0, 0, 0, 0]);
        memory.learn(6, &phrase(&[19, 24, 21]));
        assert_eq!(memory.status(), [1, 3, 2, 0, 0]);
        assert_eq!(memory.due(9, 8, Hypnotic), None, "too recent");
        assert_eq!(
            memory.due(13, 8, Hypnotic),
            None,
            "not a long phrase entrance"
        );
        assert_eq!(memory.due(13, 5, Hypnotic), Some((Pick::solo(3), original)));
        memory.launched(13, Pick::solo(3));
        assert_eq!(memory.status(), [1, 3, 2, 3, 1]);
        memory.downbeat();
        assert_eq!(memory.status(), [1, 3, 2, 0, 1]);
        assert_eq!(memory.due(17, 5, Hypnotic), None, "cooldown");
        assert_eq!(memory.due(25, 4, Hypnotic), None, "breakdown");
        assert_eq!(memory.due(25, 8, Hypnotic), Some((Pick::solo(3), original)));
    }

    #[test]
    fn recognition_outlasts_the_eight_call_style_window_and_prefers_human_support() {
        let mut memory = Memory::default();
        let theme = phrase(&[38, 43, 39]);
        memory.learn(1, &theme);
        for b in 2..=15 {
            memory.learn(b, &phrase(&[38, 43, 40 + b as u8]));
        }
        memory.learn(16, &phrase(&[50, 55, 51]));
        assert_eq!(memory.status(), [1, 1, 2, 0, 0]);
        for b in 17..=40 {
            memory.learn(b, &phrase(&[38, 43, 40 + b as u8]));
        }
        // The full store preserves confirmed phrases, with the earliest
        // original winning ties until a different one gets another vote.
        let later = phrase(&[38, 43, 80]);
        memory.learn(41, &later);
        assert_eq!(memory.status(), [1, 1, 2, 0, 0]);
        memory.learn(42, &later);
        assert_eq!(memory.status(), [1, 40, 3, 0, 0]);
    }

    #[test]
    fn only_accepted_quotes_advance_a_figures_cycle_and_new_favourites_start_at_home() {
        let mut memory = Memory::new(true);
        let theme = phrase(&[38, 43, 39]);
        memory.learn(1, &theme);
        memory.learn(2, &theme);
        let mut heard = [theme; 5];
        for (i, (kind, count)) in [(0, 0), (1, 1), (2, 2), (3, 3), (0, 3)]
            .into_iter()
            .enumerate()
        {
            let bar = 9 + i * 8;
            let (source, quote) = memory.due(bar, 8, Hypnotic).unwrap();
            assert_eq!(memory.due(bar, 8, Hypnotic), Some((source, quote)));
            assert_eq!(quote == theme, kind == 0);
            if kind != 0 {
                assert!(!heard[..i].contains(&quote));
            }
            heard[i] = quote;
            memory.launched(bar, source);
            assert_eq!(memory.development_status(), [1, kind, count]);
            assert_eq!(memory.status(), [1, 1, 2, 1, i + 1]);
            memory.downbeat();
            assert_eq!(memory.development_status(), [1, 0, count]);
        }
        let new = phrase(&[38, 45, 38]);
        for bar in 42..=44 {
            memory.learn(bar, &new);
        }
        let (source, quote) = memory.due(49, 8, Hypnotic).unwrap();
        assert_eq!((source, quote), (Pick::solo(42), new));
        memory.launched(49, source);
        assert_eq!(memory.development_status(), [1, 0, 3]);
        assert_eq!(memory.status(), [1, 42, 3, 42, 6]);
    }
}
