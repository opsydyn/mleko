//! Rebuild long-term musical evidence from this verified song alone.
use super::{Action, Error, History, Result};
use crate::score::{
    Score, Step,
    proposal::{Change, PlanRecipe, Scene},
};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Serialize, Clone, Copy)]
pub struct SourceVote<'a> {
    pub number: usize,
    pub decision: &'a str,
    pub proposal: &'a str,
    pub reviewer: &'a str,
    pub outcome: &'static str,
}

#[derive(Debug, Serialize)]
pub struct Inspiration<'a> {
    #[serde(flatten)]
    pub vote: SourceVote<'a>,
    pub basis: &'static str,
    pub bars: Vec<usize>,
    pub changes: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Motif<'a> {
    pub source: SourceVote<'a>,
    pub bar: usize,
    pub accepted: usize,
    pub rejected: usize,
    pub current_bars: Vec<usize>,
    pub occurrences: usize,
}

#[derive(Debug, Serialize)]
pub struct Arrangement<'a> {
    pub source: SourceVote<'a>,
    pub motif: usize,
    pub length: usize,
    pub scenes: &'a [Scene],
}

#[derive(Debug, Serialize, Default)]
pub struct Repertoire<'a> {
    pub decisions: usize,
    pub motifs: Vec<Motif<'a>>,
    pub arrangements: Vec<Arrangement<'a>>,
    pub truncated: bool,
    pub rejected: Vec<SourceVote<'a>>,
}

// A single attack or silence is too little evidence of a melodic identity.
// Keep every rest, tie, gate, accent and slide. Only global pitch may change.
type Shape = [(i16, u8, bool, bool); 16];
fn shape(steps: &[Step; 16]) -> Option<Shape> {
    let mut origin = None;
    let mut attacks = 0;
    let key = steps.map(|s| match s {
        Step::Rest => (-200, 0, false, false),
        Step::Tie => (-201, 0, false, false),
        Step::Note {
            pitch,
            gate,
            accent,
            slide,
        } => {
            attacks += 1;
            (
                i16::from(pitch) - i16::from(*origin.get_or_insert(pitch)),
                gate,
                accent,
                slide,
            )
        }
    });
    (attacks >= 2).then_some(key)
}

fn changed(a: &Score, b: &Score) -> Vec<usize> {
    (0..a.bars())
        .filter(|&i| a.pattern(i).steps != b.pattern(i).steps || a.panel(i) != b.panel(i))
        .collect()
}

impl History {
    fn votes<'a>(&'a self, reviewer: Option<&'a str>) -> impl Iterator<Item = SourceVote<'a>> + 'a {
        self.records()
            .iter()
            .enumerate()
            .rev()
            .filter_map(move |(idx, r)| {
                if reviewer.is_some_and(|who| who != r.request.actor) {
                    return None;
                }
                let (proposal, outcome) = match &r.request.action {
                    Action::Accept { proposal } => (proposal, "accepted"),
                    Action::Reject { proposal } => (proposal, "rejected"),
                    _ => return None,
                };
                Some(SourceVote {
                    number: idx + 1,
                    decision: &r.id,
                    proposal,
                    reviewer: &r.request.actor,
                    outcome,
                })
            })
    }

    pub fn repertoire<'a>(
        &'a self,
        first: usize,
        last: usize,
        reviewer: Option<&'a str>,
    ) -> Result<Repertoire<'a>> {
        if first == 0 || last < first || last - first >= 8 || last > self.current().bars() {
            return Err(Error::Invalid("repertoire needs 1–8 current bars"));
        }
        let mut result = Repertoire::default();
        let mut locations: BTreeMap<Shape, Vec<usize>> = BTreeMap::new();
        for i in 0..self.current().bars() {
            if let Some(key) = shape(&self.current().pattern(i).steps) {
                locations.entry(key).or_default().push(i + 1);
            }
        }
        let mut motifs = BTreeMap::new();
        for vote in self.votes(reviewer) {
            let (stage, review) = self.proposal(vote.proposal)?;
            let PlanRecipe::Song(recipe) = review.recipe() else {
                continue;
            };
            result.decisions += 1;
            if vote.outcome == "accepted" {
                if let Change::Arrange {
                    motif,
                    length,
                    scenes,
                    ..
                } = &recipe.change
                {
                    if result.arrangements.len() < 4 {
                        result.arrangements.push(Arrangement {
                            source: vote,
                            motif: *motif,
                            length: *length,
                            scenes,
                        });
                    } else {
                        result.truncated = true
                    }
                }
            } else if result.rejected.len() < 4 {
                result.rejected.push(vote);
            } else {
                result.truncated = true
            }
            let parent = self.score(&stage.request.expected)?;
            let candidate = self.candidate(vote.proposal)?;
            let mut seen = BTreeSet::new();
            for i in 0..candidate.bars() {
                let steps = &candidate.pattern(i).steps;
                if parent.pattern(i).steps == *steps {
                    continue;
                }
                let Some(key) = shape(steps) else { continue };
                if !seen.insert(key) {
                    continue;
                }
                let entry = motifs.entry(key).or_insert_with(|| Motif {
                    source: vote,
                    bar: i + 1,
                    accepted: 0,
                    rejected: 0,
                    current_bars: vec![],
                    occurrences: 0,
                });
                if vote.outcome == "accepted" {
                    if entry.accepted == 0 {
                        entry.source = vote;
                        entry.bar = i + 1;
                    }
                    entry.accepted += 1;
                } else {
                    entry.rejected += 1;
                }
            }
        }
        for (key, mut motif) in motifs {
            if motif.accepted == 0 {
                continue;
            }
            let mut bars = locations.remove(&key).unwrap_or_default();
            motif.occurrences = bars.len();
            bars.sort_by_key(|b| !(first..=last).contains(b));
            bars.truncate(8);
            motif.current_bars = bars;
            result.motifs.push(motif);
        }
        result.motifs.sort_by_key(|m| {
            std::cmp::Reverse((
                m.current_bars.iter().any(|b| (first..=last).contains(b)),
                m.accepted,
                m.occurrences,
                m.source.number,
            ))
        });
        result.truncated |= result.motifs.len() > 6;
        result.motifs.truncate(6);
        Ok(result)
    }

    /// A citation must concern these bars, a motif in use, or a scene sequence
    /// actually being reprised. An arbitrary older vote cannot be attached.
    pub fn inspiration(
        &self,
        id: &str,
        first: usize,
        last: usize,
        change: &Change,
    ) -> Result<Inspiration<'_>> {
        if first == 0 || last < first || last > self.current().bars() || last - first >= 8 {
            return Err(Error::Invalid("invalid citation range"));
        }
        let vote = self
            .votes(None)
            .find(|v| v.decision == id)
            .ok_or(Error::Invalid("unknown decision"))?;
        let (stage, review) = self.proposal(vote.proposal)?;
        let PlanRecipe::Song(recipe) = review.recipe() else {
            return Err(Error::Invalid("expected a song decision"));
        };
        let original = self.score(&stage.request.expected)?;
        let candidate = self.candidate(vote.proposal)?;
        let bars = changed(original, &candidate);
        if bars.is_empty() {
            return Err(Error::Invalid("no changed bars"));
        }
        let (start, end, reason) = if bars.iter().any(|i| (first..=last).contains(&(i + 1))) {
            (first, last, "passage")
        } else if matches!((&recipe.change,change),
            (Change::Arrange{scenes:a,..},Change::Arrange{scenes:b,..})
            if a.iter().map(|s|s.role).eq(b.iter().map(|s|s.role)))
        {
            (bars[0] + 1, bars[0] + 1, "scene_order")
        } else {
            let range = match change {
                Change::Arrange { motif, length, .. }
                    if *motif > 0
                        && (1..=8).contains(length)
                        && motif.saturating_add(*length - 1) <= self.current().bars() =>
                {
                    *motif - 1..*motif - 1 + *length
                }
                _ => first - 1..last,
            };
            let keys: BTreeSet<_> = range
                .filter_map(|i| shape(&self.current().pattern(i).steps))
                .collect();
            let i = bars
                .iter()
                .copied()
                .find(|&i| {
                    original.pattern(i).steps != candidate.pattern(i).steps
                        && shape(&candidate.pattern(i).steps).is_some_and(|k| keys.contains(&k))
                })
                .ok_or(Error::Invalid(
                    "decision does not match passage, motif or scene order",
                ))?;
            (i + 1, i + 1, "motif")
        };
        Ok(Inspiration {
            vote,
            basis: reason,
            bars: bars
                .into_iter()
                .map(|i| i + 1)
                .filter(|i| (start..=end).contains(i))
                .collect(),
            changes: self.musical_changes(vote.proposal, start, end)?,
        })
    }

    /// Compare complete changed bars, retaining their spacing. A different
    /// absolute start or bank slot alone does not make an idea new.
    pub fn prior_results<'a>(
        &'a self,
        proposal: &str,
        reviewer: Option<&'a str>,
    ) -> Result<Vec<SourceVote<'a>>> {
        let (stage, _) = self.proposal(proposal)?;
        let base = self.score(&stage.request.expected)?;
        let candidate = self.candidate(proposal)?;
        let target = changed(base, &candidate);
        let mut found = vec![];
        if target.is_empty() {
            return Ok(found);
        }
        for vote in self.votes(reviewer) {
            if vote.proposal == proposal {
                continue;
            }
            let (other, review) = self.proposal(vote.proposal)?;
            if !review.is_song() {
                continue;
            }
            let old = self.score(&other.request.expected)?;
            let result = self.candidate(vote.proposal)?;
            let bars = changed(old, &result);
            if bars.len() == target.len()
                && target.iter().zip(&bars).all(|(&x, &y)| {
                    x - target[0] == y - bars[0]
                        && candidate.pattern(x).steps == result.pattern(y).steps
                        && candidate.panel(x) == result.panel(y)
                })
            {
                found.push(vote);
                if found.len() == 8 {
                    break;
                }
            }
        }
        Ok(found)
    }
}
