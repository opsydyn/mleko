//! Song-local choices, derived only from explicit comparisons of recorded
//! passages. The index is rebuilt from verified takes on every import.
use super::{Action, Error, History, Result, answers::pack};
use crate::score::Step;
use serde_json::{Value, json};
use std::collections::BTreeMap;

pub(super) struct Passage {
    pub bars: usize,
    pub rate: u32,
    pub figure: Option<(usize, [Step; 16])>,
}

impl Passage {
    pub fn seed(&self) -> Option<Value> {
        let (bar, steps) = self.figure?;
        Some(json!({"bar":bar,"packet":steps.map(pack)}))
    }
}

#[derive(Default)]
pub(super) struct Preferences {
    pub moments: BTreeMap<String, Passage>,
    pairs: BTreeMap<(String, String), usize>,
}

fn key(a: &str, b: &str) -> (String, String) {
    (a.min(b).into(), a.max(b).into())
}

impl Preferences {
    pub fn set(&mut self, a: &str, b: &str, selected: bool, index: usize) {
        let pair = key(a, b);
        if selected {
            self.pairs.insert(pair, index);
        } else {
            self.pairs.remove(&pair);
        }
    }
}

#[derive(Default)]
struct Standing {
    wins: usize,
    losses: usize,
    latest: usize,
}

impl History {
    pub(super) fn check_preference(
        &self,
        a: &str,
        b: &str,
        preferred: Option<&str>,
        tip: &str,
    ) -> Result<()> {
        if tip != self.tip() {
            return Err(Error::Invalid("history changed, listen again"));
        }
        let passage = |id: &str| {
            self.preferences
                .moments
                .get(id)
                .ok_or(Error::Invalid("choose two recorded favourites"))
        };
        let (left, right) = (passage(a)?, passage(b)?);
        if a == b
            || left.bars != right.bars
            || left.rate != right.rate
            || self.score(a)?.bpm() != self.score(b)?.bpm()
            || preferred.is_some_and(|id| id != a && id != b)
        {
            return Err(Error::Invalid(
                "choose one side of two compatible favourites",
            ));
        }
        let current = self.preferences.pairs.get(&key(a, b)).and_then(|&i| {
            match &self.records[i].request.action {
                Action::Preference { preferred, .. } => preferred.as_deref(),
                _ => None,
            }
        });
        if current == preferred {
            return Err(Error::Invalid("unchanged favourite preference"));
        }
        Ok(())
    }

    // A pair contributes once even if the operator swaps A/B or changes
    // their mind. A tie or a net loss is never an endorsement.
    fn ranked(&self, reviewer: Option<&str>) -> Vec<(&str, Standing)> {
        let mut totals = BTreeMap::<&str, Standing>::new();
        for &i in self.preferences.pairs.values() {
            let request = &self.records[i].request;
            if reviewer.is_some_and(|actor| request.actor != actor) {
                continue;
            }
            if let Action::Preference {
                a,
                b,
                preferred: Some(id),
                ..
            } = &request.action
            {
                let winner = totals.entry(id).or_default();
                winner.wins += 1;
                winner.latest = winner.latest.max(i);
                totals
                    .entry(if a == id { b } else { a })
                    .or_default()
                    .losses += 1;
            }
        }
        let mut candidates: Vec<_> = totals
            .into_iter()
            .filter(|(id, n)| n.wins > n.losses && self.preferences.moments[*id].figure.is_some())
            .collect();
        candidates.sort_unstable_by_key(|(_, n)| {
            std::cmp::Reverse((n.wins - n.losses, n.wins, n.latest))
        });

        // Keep the strongest performance of each contour. A transposition
        // cannot earn another slot or lend its votes to a different version.
        let row = |id: &str| self.preferences.moments[id].figure.unwrap().1;
        let mut selected: Vec<(&str, Standing)> = Vec::with_capacity(4);
        for (id, standing) in candidates {
            if !selected
                .iter()
                .any(|(prev, _)| crate::score::same_motif(&row(id), &row(prev)))
            {
                selected.push((id, standing));
                if selected.len() == 4 {
                    break;
                }
            }
        }
        selected
    }

    /// The original performed figure, ready to arm on the next local pass.
    pub fn remembered(&self) -> Result<Option<(usize, [Step; 16])>> {
        Ok(self.remembered_set().into_iter().next())
    }

    /// Up to four distinct, positively reviewed motifs, strongest first.
    pub fn remembered_set(&self) -> Vec<(usize, [Step; 16])> {
        self.ranked(None)
            .into_iter()
            .filter_map(|(id, _)| self.preferences.moments[id].figure)
            .collect()
    }

    pub fn favourite_memory(&self, reviewer: Option<&str>) -> Option<Value> {
        self.motif_library(reviewer).into_iter().next()
    }

    /// Bounded musical evidence for the studio, CLI and read-only MCP.
    pub fn motif_library(&self, reviewer: Option<&str>) -> Vec<Value> {
        self.ranked(reviewer)
            .into_iter()
            .filter_map(|(id, standing)| {
                let (bar, steps) = self.preferences.moments[id].figure?;
                let decision = &self.records[standing.latest];
                Some(json!({"version":id, "bar":bar, "steps":steps,
                "wins":standing.wins,"losses":standing.losses,
                "decision":decision.id,"reviewer":decision.request.actor}))
            })
            .collect()
    }

    pub(super) fn picks(&self) -> Vec<Value> {
        self.preferences
            .pairs
            .iter()
            .filter_map(|((a, b), &i)| {
                if let Action::Preference { preferred, .. } = &self.records[i].request.action {
                    Some(json!({"a":a,"b":b,"preferred":preferred}))
                } else {
                    None
                }
            })
            .collect()
    }
}
