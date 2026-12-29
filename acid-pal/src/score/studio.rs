//! Offline project transactions for the variation panel. Each request replays
//! an immutable journal and only returns a replacement on success.
use super::{
    Score, Transform,
    branches::{self, Action, Agent, Operation, PatternChange, Project, Record, head_agent},
};
use crate::clock::{Plan, boundary};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[cfg(all(target_arch = "wasm32", feature = "variations"))]
mod wasm;

pub const MAX_RECORDS: usize = 512;
pub const MAX_BYTES: usize = 1024 * 1024;
const RATE: u32 = 48_000;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Branch(#[from] branches::Error),
    #[error(transparent)]
    Score(#[from] super::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Input(&'static str),
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Archive {
    // Keep these as UTF-8 strings. JS cannot safely round-trip 64-bit seeds.
    pub base: String,
    pub history: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Proposal {
    pub branch: String,
    pub revision: u64,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Request {
    Proposals {
        expected: u64,
        proposals: Vec<Proposal>,
    },
    Review {
        name: Option<String>,
    },
    Generate {
        expected: u64,
        pattern: usize,
        seed: u32,
        octave: u8,
        accent: u8,
        slide: u8,
        gate: u8,
    },
    Merge {
        expected: u64,
        source: String,
        source_revision: u64,
    },
    Restore {
        expected: u64,
        to: u64,
    },
}

#[derive(Serialize)]
pub struct Review {
    pub archive: Archive,
    pub names: Vec<String>,
    pub agent: Option<Agent>,
    pub edits: BTreeMap<usize, Transform>,
    pub selected: Option<String>,
    pub source_revision: Option<u64>,
    pub main: String,
    pub candidate: Option<String>,
    pub changes: Vec<PatternChange>,
    pub conflict: Option<String>,
    pub previous: Option<u64>,
    pub restored: bool,
    pub order: Vec<usize>,
    pub clock: Vec<u32>,
}

impl Archive {
    pub fn check_size(&self) -> Result<(), Error> {
        self.check_space(0)
    }

    fn check_space(&self, extra: usize) -> Result<(), Error> {
        let bytes = self.base.len() + self.history.iter().map(String::len).sum::<usize>();
        if bytes + extra > MAX_BYTES {
            return Err(Error::Input("Browser project history exceeds 1 MiB."));
        }
        Ok(())
    }
}

struct Session {
    archive: Archive,
    project: Project,
    records: Vec<Record>,
    names: Vec<String>,
    previous: Option<u64>,
    restored: bool,
}

fn main_op(expected: u64, action: Action) -> Operation {
    Operation {
        branch: "main".into(),
        expected,
        action,
    }
}

impl Session {
    fn apply(&mut self, op: &Operation) -> Result<(), Error> {
        self.project.apply(op)?;
        if let Action::Fork { name } = &op.action {
            self.names.push(name.clone());
        } else if op.branch == "main" {
            self.previous = Some(op.expected);
            self.restored = matches!(op.action, Action::Revert { .. }) && !self.restored;
        }
        Ok(())
    }

    // Count the exact serialized bytes, including a pending merge when planning Undo.
    fn prepare(
        &self,
        operation: Operation,
        pending: Option<usize>,
    ) -> Result<(Record, String), Error> {
        let id = self.archive.history.len() + 1 + usize::from(pending.is_some());
        if id > MAX_RECORDS {
            return Err(Error::Input(
                "History full. Save the project and open its main score to continue.",
            ));
        }
        let record = Record {
            version: 1,
            id,
            operation,
            agent: None,
        };
        let text = serde_json::to_string_pretty(&record)? + "\n";
        self.archive
            .check_space(text.len() + pending.unwrap_or_default())?;
        Ok((record, text))
    }

    fn append(&mut self, operation: Operation) -> Result<(), Error> {
        let (record, text) = self.prepare(operation, None)?;
        self.apply(&record.operation)?;
        self.archive.history.push(text);
        self.records.push(record);
        Ok(())
    }

    fn open(archive: Archive) -> Result<Self, Error> {
        if archive.history.len() > MAX_RECORDS {
            return Err(Error::Input("This panel supports up to 512 operations."));
        }
        archive.check_size()?;
        let score = Score::parse(&archive.base)?;
        if score.revision() > ((1u64 << 53) - 1) - MAX_RECORDS as u64 {
            return Err(Error::Input(
                "Revision exceeds the browser's safe integer range.",
            ));
        }
        let mut session = Self {
            archive,
            project: Project::new(score),
            records: Vec::new(),
            names: Vec::new(),
            previous: None,
            restored: false,
        };
        for i in 0..session.archive.history.len() {
            let r: Record = serde_json::from_str(&session.archive.history[i])?;
            r.check(&session.records)?;
            session.apply(&r.operation)?;
            session.records.push(r);
        }
        Ok(session)
    }

    /// Approval must be audible in the arrangement, writable and reversible.
    /// The CLI can still edit patterns outside the playing order.
    fn preview_merge(
        &self,
        expected: u64,
        source: &str,
        source_revision: u64,
    ) -> Result<(Operation, Vec<PatternChange>), Error> {
        let op = main_op(
            expected,
            Action::Merge {
                source: source.into(),
                source_revision,
            },
        );
        let changes = self.project.preview(&op)?;
        if changes.iter().all(|c| c.bars.is_empty()) {
            return Err(Error::Input("No changes in the playing order."));
        }
        let (record, text) = self.prepare(op, None)?;
        // A successful preview checked expected against the browser-safe main revision.
        self.prepare(
            main_op(expected + 1, Action::Revert { to: expected }),
            Some(text.len()),
        )?;
        Ok((record.operation, changes))
    }

    /// Check the entire review set both before publication and on first open.
    /// No operation from a file is interpreted as a request to change main.
    fn proposals(&self, expected: u64, proposals: &[Proposal]) -> Result<String, Error> {
        if !(1..=3).contains(&proposals.len()) {
            return Err(Error::Input("Submit one to three agent proposals."));
        }
        let mut seen = Vec::new();
        for p in proposals {
            if !head_agent(&self.records, &p.branch).is_some_and(|a| a.note.is_some()) {
                return Err(Error::Input("Select an edited agent branch."));
            }
            let (_, mut changes) = self.preview_merge(expected, &p.branch, p.revision)?;
            // Edits to patterns absent from the order cannot distinguish two takes.
            changes.retain(|c| !c.bars.is_empty());
            if seen.contains(&changes) {
                return Err(Error::Input("Submit distinct musical variations."));
            }
            seen.push(changes);
        }
        Ok(proposals[0].branch.clone())
    }

    /// Fork up to three different proposals from exactly the same parent.
    /// Duplicate results on sparse lines never add empty or identical siblings.
    fn generate(
        &mut self,
        expected: u64,
        pattern: usize,
        seed: u32,
        amounts: [u8; 4],
    ) -> Result<String, Error> {
        let [octave, accent, slide, gate] = amounts;
        let mut unique = Vec::new();
        let start = self.names.len();
        for offset in 0..3 {
            let seed = u64::from(seed) + offset;
            let change = Transform::Vary {
                seed,
                octave,
                accent,
                slide,
                gate,
            };
            let action = Action::Transform { pattern, change };
            let proposed = match self.project.preview(&main_op(expected, action.clone())) {
                Ok(diff) => diff,
                Err(branches::Error::Unchanged) => continue,
                Err(e) => return Err(e.into()),
            };
            if unique.contains(&proposed) {
                continue;
            }
            unique.push(proposed);
            let mut name = format!("take-{seed}");
            let mut suffix = 1;
            while self.names.contains(&name) {
                suffix += 1;
                name = format!("take-{seed}-{suffix}");
            }
            self.append(main_op(expected, Action::Fork { name: name.clone() }))?;
            self.append(Operation {
                branch: name.clone(),
                expected,
                action,
            })?;
        }
        // Check every sibling against the final journal size before publishing any.
        for name in &self.names[start..] {
            self.preview_merge(expected, name, self.project.score(name)?.revision())?;
        }
        self.names.get(start).cloned().ok_or(Error::Input(
            "No notes changed. Raise a dial or try another pattern.",
        ))
    }

    fn review(mut self, selected: Option<String>, with_clock: bool) -> Result<Review, Error> {
        let current = self.project.score("main")?;
        let previous = self.previous.filter(|&to| {
            self.prepare(main_op(current.revision(), Action::Revert { to }), None)
                .is_ok()
        });
        let main = current.json()? + "\n";
        let order = current.order();
        let clock = if with_clock {
            let plan = audition_plan(current)?;
            (0..=order.len() * 16 * passes(current))
                .map(|i| plan.frame(boundary(i, current.swing())) as u32)
                .collect()
        } else {
            Vec::new()
        };
        let mut changes = Vec::new();
        let mut candidate = None;
        let mut source_revision = None;
        let mut conflict = None;
        if let Some(name) = &selected {
            if name == "main" {
                return Err(Error::Input("Select a variation to compare with main."));
            }
            let revision = self.project.score(name)?.revision();
            source_revision = Some(revision);
            match self.preview_merge(current.revision(), name, revision) {
                Ok((op, delta)) => {
                    changes = delta;
                    // Audition the actual proposed merge in this disposable replay.
                    // It is never written to the returned archive on review.
                    self.project.apply(&op)?;
                    candidate = Some(self.project.score("main")?.json()? + "\n");
                }
                Err(e) => {
                    conflict = Some(e.to_string());
                    changes = self.project.diff("main", name)?;
                    candidate = Some(self.project.score(name)?.json()? + "\n");
                }
            }
        }
        // Initialize the generator from the most recent agent edit per pattern.
        // The ordered journal remains authoritative for the complete performance.
        let edits = self
            .records
            .iter()
            .filter(|r| r.agent.is_some() && Some(&r.operation.branch) == selected.as_ref())
            .filter_map(|r| match r.operation.action {
                Action::Transform { pattern, change } => Some((pattern, change)),
                _ => None,
            })
            .collect();
        Ok(Review {
            edits,
            archive: self.archive,
            names: self.names,
            agent: selected
                .as_ref()
                .and_then(|name| head_agent(&self.records, name))
                .cloned(),
            selected,
            source_revision,
            main,
            candidate,
            changes,
            conflict,
            previous,
            restored: self.restored,
            order,
            clock,
        })
    }
}

pub fn transact(archive: Archive, request: Request) -> Result<Review, Error> {
    let mut session = Session::open(archive)?;
    let selected = match request {
        Request::Proposals {
            expected,
            proposals,
        } => Some(session.proposals(expected, &proposals)?),
        Request::Review { name } => name.or_else(|| session.names.last().cloned()),
        Request::Generate {
            expected,
            pattern,
            seed,
            octave,
            accent,
            slide,
            gate,
        } => Some(session.generate(expected, pattern, seed, [octave, accent, slide, gate])?),
        Request::Merge {
            expected,
            source,
            source_revision,
        } => {
            let (op, _) = session.preview_merge(expected, &source, source_revision)?;
            session.append(op)?;
            Some(source)
        }
        Request::Restore { expected, to } => {
            session.append(main_op(expected, Action::Revert { to }))?;
            None
        }
    };
    session.review(selected, true)
}

/// Headless diff and proposed merge. This is not a request for audio or a browser clock.
pub fn compare(archive: Archive, branch: &str) -> Result<Review, Error> {
    Session::open(archive)?.review(Some(branch.into()), false)
}

fn passes(score: &Score) -> usize {
    if score.bars() <= 2 { 2 } else { 1 }
}

pub fn instrument(score: &Score) -> impl Serialize + '_ {
    #[derive(Serialize)]
    struct Instrument<'a> {
        voice: &'static str,
        patch: super::Patch,
        performance: Option<&'a [super::Bar]>,
        pattern_cutoffs_hz: Vec<u16>,
    }
    Instrument {
        voice: "evolution",
        patch: score.patch(),
        performance: score.0.performance.as_deref(),
        pattern_cutoffs_hz: score.patterns().iter().map(|p| p.cutoff_hz).collect(),
    }
}

pub fn audition_plan(score: &Score) -> Result<Plan, Error> {
    let plan = Plan::new(score, passes(score), RATE)?;
    if plan.frames() > 120 * u64::from(RATE) {
        return Err(Error::Input(
            "Use a score of two minutes or less for browser comparison.",
        ));
    }
    Ok(plan.with_evolution_voice())
}
