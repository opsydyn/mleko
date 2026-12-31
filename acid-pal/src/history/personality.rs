//! Style is a way of writing an ordinary, replayable phrase. No new journal
//! opcode or runtime preset is needed to play the accepted result.
use super::{Error, History, Result};
use crate::score::proposal::personality::pitch;
pub use crate::score::proposal::{Evolution, Personality};
use crate::score::{
    Curve, Step,
    proposal::{Cell, Change, Review, SongRecipe},
};
use serde_json::{Value, json};

impl Personality {
    /// One span, one review. An optional response supplies the already
    /// validated rhythmic answer to a call (including any recalled motif).
    pub fn draft(
        self,
        h: &History,
        actor: &str,
        first: usize,
        last: usize,
        reply: Option<(&str, Vec<Cell>)>,
    ) -> Result<(Review, Value)> {
        let base = h.current();
        if base.locked() {
            return Err(crate::score::Error::Locked.into());
        }
        if first == 0 || first > last || last > base.bars() || last - first >= 8 {
            return Err(Error::Invalid("select 1–8 bars within the current score"));
        }
        let profile = self.profile();
        let mut target = profile.target;
        let mut curve = profile.curve;
        let count = last - first + 1;
        let (role, mut edits) = match reply {
            None => ("Phrase", Vec::new()),
            Some((role, mut edits)) => {
                // Retain the call's pitch contour, rests, spacing and safe
                // exits. Differentiate note attacks without rebuilding ties.
                for (i, cell) in edits.iter_mut().enumerate() {
                    if let Step::Note {
                        accent,
                        gate,
                        slide,
                        ..
                    } = &mut cell.value
                    {
                        (*gate, *accent) = match self {
                            Self::Hypnotic => (9, false),
                            Self::Industrial => {
                                *slide = false;
                                (2, true)
                            }
                            Self::Psychedelic => (10, i % 3 == 1),
                            Self::PeakTime => (
                                if i % 2 == 0 { 4 } else { 8 },
                                i % 2 == 1 || cell.bar == last,
                            ),
                        };
                    }
                }
                if role == "Release" {
                    // A falling call or saturated exchange must not launch
                    // another climb, even under Peak Time.
                    let cutoff = f64::from(base.cutoff_at(first - 1));
                    target[0] = (cutoff * 0.55).round().max(40.).min(target[0]);
                    target[2] *= 0.5;
                    target[4] *= 0.55;
                    curve = Curve::EaseOut;
                }
                (role, edits)
            }
        };
        let order = base.order();
        let mut sounding = 0;
        for bar in first..=last {
            let row = &base.patterns()[order[bar - 1] - 1].steps;
            let Some(root) = row.iter().find_map(|s| pitch(*s)) else {
                continue;
            };
            sounding += 1;
            let offset = bar - first;
            // Keep the existing 16-cell limit. Shorter selections allow
            // deeper articulation edits. Leave headroom for every later bar.
            let quota = 16usize.saturating_sub(edits.len()) / (last - bar + 1);
            let budget = if role == "Phrase" {
                if self == Self::PeakTime && count > 1 && offset < count / 2 {
                    1
                } else {
                    quota.min(5)
                }
            } else {
                // Never fill a deliberate gap in an answer or change a
                // callback's pitches. Just colour existing attacks.
                quota.min(1)
            };
            if budget == 0 {
                continue;
            }
            let mut candidates = Vec::new();
            if role == "Phrase" {
                self.gestures(row, root, offset, count, |cell| candidates.push(cell));
            }
            // If a line has no spare subdivisions, re-articulate its own
            // attacks. Preserve every cross-bar slide.
            for i in (0..16).rev() {
                if let Step::Note { pitch, slide, .. } = row[i] {
                    let (gate, accent) = match self {
                        Self::Hypnotic => (10, i == 0),
                        Self::Industrial => (2, true),
                        Self::Psychedelic => (11, (i + offset).is_multiple_of(3)),
                        Self::PeakTime => (5, true),
                    };
                    candidates.push((
                        i,
                        Step::Note {
                            pitch,
                            slide,
                            gate,
                            accent,
                        },
                    ));
                }
            }
            let before = edits.len();
            for (i, value) in candidates {
                if edits.len() - before == budget {
                    break;
                }
                if row[i] == value || edits.iter().any(|e| e.bar == bar && e.step == i + 1) {
                    continue;
                }
                edits.push(Cell {
                    bar,
                    step: i + 1,
                    value,
                });
            }
        }
        if sounding == 0 && edits.is_empty() {
            return Err(Error::Invalid("select a phrase containing notes"));
        }
        if edits.is_empty() {
            return Err(Error::Invalid(
                "this phrase already has the requested articulation",
            ));
        }
        edits.sort_by_key(|cell| (cell.bar, cell.step));
        // Keep identical standalone studio drafts discoverable after another
        // proposal is staged on the same version. MCP writes still pin the tip.
        let pin = if actor == "studio" && role == "Phrase" {
            h.head()
        } else {
            h.tip()
        };
        let operation_id = format!("{}-{role}-{first}-{last}-{}", profile.name, &pin[..8]);
        let note = if role == "Phrase" {
            format!("{} {}", profile.phrasing, profile.tension)
        } else {
            format!("{} {role}. {}", profile.name, profile.articulation)
        };
        let target = target.map(Some);
        let plan = json!({"operation_id":operation_id,"note":note,"edits":edits,"target":target,"curve":curve});
        let review = base.propose_song(
            actor,
            SongRecipe {
                expected: base.revision(),
                operation_id,
                note,
                change: Change::Phrase {
                    first,
                    last,
                    edits,
                    target,
                    curve,
                },
            },
        )?;
        Ok((
            review,
            json!({"style":self,"profile":profile,"role":role,"first":first,"last":last,"wait":false,"plan":plan}),
        ))
    }
}

impl Evolution {
    pub fn draft(
        self,
        h: &History,
        actor: &str,
        first: usize,
        last: usize,
    ) -> Result<(Review, Value)> {
        let base = h.current();
        let change = self.change(base, first, last)?;
        let Change::Arrange { ref scenes, .. } = change else {
            unreachable!()
        };
        let pin = if actor == "studio" { h.head() } else { h.tip() };
        let names = [self.from, self.via, self.to].map(|style| style.profile().name);
        let operation_id = format!(
            "Arc-{}-{first}-{last}-{}-{}-{}",
            names.join("-"),
            self.motif,
            self.length,
            &pin[..8]
        );
        let note = format!(
            "{} through {} to {}. Strip back bar {} and recall the motif from bar {} at bar {}.",
            names[0], names[1], names[2], scenes[3].first, self.motif, scenes[4].first
        );
        let view = json!({"first":first,"last":last,"span":[first,scenes[7].last],"scenes":scenes,
          "motif_returns":[scenes[4].first,scenes[7].last+1-self.length],
          "plan":{"operation_id":operation_id,"note":note,"evolution":self}});
        let review = base.propose_song(
            actor,
            SongRecipe {
                expected: base.revision(),
                operation_id,
                note,
                change,
            },
        )?;
        Ok((review, view))
    }
}
