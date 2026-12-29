//! A disposable view of decisions, scoped to one journal and one passage.
use super::{Action, Error, History, Result};
use crate::score::{Score, Step};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Debug, Serialize)]
pub struct Evidence<'a> {
    pub number: usize,
    pub decision: &'a str,
    pub proposal: &'a str,
    pub reviewer: &'a str,
    pub outcome: &'static str,
    pub bars: Vec<usize>,
    pub changes: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Memory<'a> {
    pub examples: Vec<Evidence<'a>>,
    pub counts: BTreeMap<String, Votes>,
    pub truncated: bool,
}
#[derive(Debug, Default, Serialize)]
pub struct Votes {
    pub accepted: usize,
    pub rejected: usize,
}

fn features(score: &Score, i: usize) -> [i64; 9] {
    let p = score.panel(i);
    let mut f = [
        0,
        0,
        0,
        0,
        p.cutoff_hz.into(),
        (p.resonance * 1000.).round() as i64,
        (p.env_mod * 1000.).round() as i64,
        p.decay_ms.into(),
        (p.accent * 1000.).round() as i64,
    ];
    for step in score.pattern(i).steps {
        if let Step::Note {
            accent,
            slide,
            gate,
            ..
        } = step
        {
            f[0] += 1;
            f[1] += i64::from(accent);
            f[2] += i64::from(slide);
            f[3] += i64::from(gate);
        }
    }
    f
}

fn difference(a: &Score, b: &Score, first: usize, last: usize) -> (Vec<usize>, Vec<String>) {
    let mut bars = vec![];
    let mut delta = [0i64; 10];
    for i in first - 1..last.min(a.bars()).min(b.bars()) {
        if a.pattern(i).steps == b.pattern(i).steps && a.panel(i) == b.panel(i) {
            continue;
        }
        bars.push(i + 1);
        // Only compare register at matching attacks. Extra notes must not
        // look like a transposition.
        for (old, new) in a.pattern(i).steps.into_iter().zip(b.pattern(i).steps) {
            if let (Step::Note { pitch: x, .. }, Step::Note { pitch: y, .. }) = (old, new) {
                delta[9] += i64::from(y) - i64::from(x);
            }
        }
        let x = features(a, i);
        let y = features(b, i);
        for j in 0..9 {
            delta[j] += y[j] - x[j]
        }
    }
    let mut changes = vec![];
    for (name, d) in [
        "attacks",
        "accented_notes",
        "slides",
        "total_gate",
        "cutoff",
        "resonance",
        "env_mod",
        "decay",
        "accent_amount",
        "matched_pitch",
    ]
    .into_iter()
    .zip(delta)
    {
        if d != 0 {
            changes.push(format!("{name}_{}", if d > 0 { "up" } else { "down" }));
        }
    }
    (bars, changes)
}

impl History {
    /// Compare one proposed answer with its own parent, even after a restore.
    pub fn musical_changes(
        &self,
        proposal: &str,
        first: usize,
        last: usize,
    ) -> Result<Vec<String>> {
        if first == 0 || first > last || last - first >= 8 {
            return Err(Error::Invalid("expected 1–8 bars"));
        }
        let (stage, _) = self.proposal(proposal)?;
        Ok(difference(
            self.score(&stage.request.expected)?,
            &self.candidate(proposal)?,
            first,
            last,
        )
        .1)
    }

    /// At most sixteen recent explicit song decisions, newest first.
    pub fn memory(&self, first: usize, last: usize, reviewer: Option<&str>) -> Result<Memory<'_>> {
        if first == 0 || first > last || last - first >= 8 || last > self.current().bars() {
            return Err(Error::Invalid("memory needs 1–8 current bars"));
        }
        let mut view = Memory {
            examples: vec![],
            counts: BTreeMap::new(),
            truncated: false,
        };
        let mut scanned = 0;
        for (idx, r) in self.records().iter().enumerate().rev() {
            if reviewer.is_some_and(|name| name != r.request.actor) {
                continue;
            }
            let (proposal, outcome) = match &r.request.action {
                Action::Accept { proposal } => (proposal, "accepted"),
                Action::Reject { proposal } => (proposal, "rejected"),
                _ => continue,
            };
            let (stage, review) = self.proposal(proposal)?;
            if !review.is_song() {
                continue;
            }
            if scanned == 16 {
                view.truncated = true;
                break;
            }
            scanned += 1;
            let (bars, changes) = difference(
                self.score(&stage.request.expected)?,
                &self.candidate(proposal)?,
                first,
                last,
            );
            if bars.is_empty() {
                continue;
            }
            for change in &changes {
                let count = view.counts.entry(change.clone()).or_default();
                if outcome == "accepted" {
                    count.accepted += 1
                } else {
                    count.rejected += 1
                }
            }
            view.examples.push(Evidence {
                number: idx + 1,
                decision: &r.id,
                proposal,
                reviewer: &r.request.actor,
                outcome,
                bars,
                changes,
            });
        }
        Ok(view)
    }
}

impl History {
    /// A fresh view after a chosen journal boundary. Never discard actual votes.
    pub fn preferences(
        &self,
        reviewer: Option<&str>,
        after: Option<&str>,
    ) -> Result<serde_json::Value> {
        let start = match after {
            Some(id) if id != self.initial() => {
                self.records()
                    .iter()
                    .position(|r| r.id == id)
                    .ok_or(Error::Invalid(
                        "preference boundary must belong to this history",
                    ))?
                    + 1
            }
            _ => 0,
        };
        let mut evidence = Vec::new();
        let mut counts = BTreeMap::<String, Votes>::new();
        let mut truncated = false;
        for r in self.records()[start..].iter().rev() {
            if reviewer.is_some_and(|v| v != r.request.actor) {
                continue;
            }
            let (id, accepted) = match &r.request.action {
                Action::Accept { proposal } => (proposal, true),
                Action::Reject { proposal } => (proposal, false),
                _ => continue,
            };
            let (stage, review) = self.proposal(id)?;
            if !review.is_song() {
                continue;
            }
            if evidence.len() == 32 {
                truncated = true;
                break;
            }
            let parent = self.score(&stage.request.expected)?;
            let (_, changes) = difference(parent, &self.candidate(id)?, 1, parent.bars());
            for name in &changes {
                let v = counts.entry(name.clone()).or_default();
                if accepted {
                    v.accepted += 1
                } else {
                    v.rejected += 1
                }
            }
            evidence.push(serde_json::json!({"decision":r.id,"reviewer":r.request.actor,"accepted":accepted,"changes":changes}));
        }
        let mut hints = BTreeMap::new();
        for (name, v) in &counts {
            if v.accepted.abs_diff(v.rejected) >= 2 {
                hints.insert(
                    name,
                    if v.accepted > v.rejected {
                        "explore"
                    } else {
                        "vary"
                    },
                );
            }
        }
        Ok(
            serde_json::json!({"after":after,"reviewer":reviewer,"evidence":evidence,"counts":counts,"hints":hints,"truncated":truncated}),
        )
    }
}
