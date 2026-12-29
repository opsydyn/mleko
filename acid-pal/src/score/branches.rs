//! Local composition history. Only pattern cells can differ between snapshots.
//! Forks share their starting node. All edits, merges and restores append a node.
use super::{Score, Step, Transform};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum Error {
    #[error("{0}")]
    Journal(&'static str),
    #[error(transparent)]
    Score(#[from] super::Error),
    #[error(
        "invalid branch name {0:?} (use 1–64 ASCII letters, digits, '-' or '_', no leading '-')"
    )]
    Name(String),
    #[error("branch {0:?} already exists")]
    Exists(String),
    #[error("unknown branch {0:?}")]
    Unknown(String),
    #[error("revision {0} is outside this branch's history")]
    Revision(u64),
    #[error("both branches changed pattern {0} differently")]
    Diverged(usize),
    #[error("no unique common base for these branches")]
    AmbiguousBase,
    #[error("operation would leave the music unchanged")]
    Unchanged,
}

/// The actor is chosen by the human launching the server. The per-actor
/// operation ID makes retries safe even after a process restart.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Agent {
    pub actor: String,
    pub operation_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

pub fn valid_id(s: &str) -> bool {
    (1..=64).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

pub fn head_agent<'a>(records: &'a [Record], branch: &str) -> Option<&'a Agent> {
    records
        .iter()
        .rev()
        .find(|r| r.target() == branch)?
        .agent
        .as_ref()
}

/// Version 1 human edits retain their exact encoding. Version 2 agent edits
/// carry provenance that survives a round trip through the offline studio.
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Record {
    pub version: u8,
    pub id: usize,
    pub operation: Operation,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<Agent>,
}

impl Record {
    pub fn target(&self) -> &str {
        match &self.operation.action {
            Action::Fork { name } => name,
            _ => &self.operation.branch,
        }
    }

    pub fn check(&self, history: &[Record]) -> Result<(), Error> {
        use Error::Journal;
        if self.id != history.len() + 1 || self.version != if self.agent.is_some() { 2 } else { 1 }
        {
            return Err(Journal("invalid history version or operation order"));
        }
        let Some(agent) = &self.agent else {
            return Ok(());
        };
        if !valid_id(&agent.actor) || !valid_id(&agent.operation_id) {
            return Err(Journal(
                "use 1–64 ASCII letters, digits, '-' or '_' for agent and operation IDs",
            ));
        }
        if history
            .iter()
            .filter_map(|r| r.agent.as_ref())
            .any(|a| a.actor == agent.actor && a.operation_id == agent.operation_id)
        {
            return Err(Journal("agent operation ID already used"));
        }
        let branch = &self.operation.branch;
        match &self.operation.action {
            Action::Fork { .. } if branch == "main" && agent.note.is_none() => Ok(()),
            Action::Transform { .. }
                if branch != "main"
                    && head_agent(history, branch).is_some_and(|a| a.actor == agent.actor) =>
            {
                let note = agent.note.as_deref().unwrap_or_default();
                if note.trim().is_empty()
                    || note.chars().count() > 140
                    || note.chars().any(char::is_control)
                {
                    return Err(Journal(
                        "provide a single listening note of 1–140 characters",
                    ));
                }
                Ok(())
            }
            _ => Err(Journal(
                "agents can only fork main or transform their own branches",
            )),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Operation {
    pub branch: String,
    pub expected: u64,
    pub action: Action,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Action {
    Fork {
        name: String,
    },
    Transform {
        pattern: usize,
        change: Transform,
    },
    Merge {
        source: String,
        source_revision: u64,
    },
    Revert {
        to: u64,
    },
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct PatternChange {
    pub pattern: usize,
    pub bars: Vec<usize>,
    pub steps: Vec<StepChange>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct StepChange {
    pub step: usize,
    pub before: Step,
    pub after: Step,
}

fn changes(before: &Score, after: &Score) -> Vec<PatternChange> {
    let mut result = Vec::new();
    for (index, (old, new)) in before.0.patterns.iter().zip(&after.0.patterns).enumerate() {
        if old.steps == new.steps {
            continue;
        }
        let steps = old
            .steps
            .iter()
            .zip(&new.steps)
            .enumerate()
            .filter(|(_, (a, b))| a != b)
            .map(|(i, (&before, &after))| StepChange {
                step: i + 1,
                before,
                after,
            })
            .collect();
        let bars = (0..after.bars())
            .filter(|&b| after.pattern_index(b) == index)
            .map(|b| b + 1)
            .collect();
        result.push(PatternChange {
            pattern: index + 1,
            bars,
            steps,
        });
    }
    result
}

struct Node {
    score: Score,
    parent: Option<usize>,
    merged: Option<usize>,
}

enum Prepared {
    Fork { name: String, head: usize },
    Commit(Node),
}

pub struct Project {
    nodes: Vec<Node>,
    heads: BTreeMap<String, usize>,
}

impl Project {
    pub fn new(score: Score) -> Self {
        Self {
            nodes: vec![Node {
                score,
                parent: None,
                merged: None,
            }],
            heads: BTreeMap::from([("main".into(), 0)]),
        }
    }

    pub fn branches(&self) -> impl Iterator<Item = (&str, u64)> {
        self.heads
            .iter()
            .map(|(name, &i)| (name.as_str(), self.nodes[i].score.revision()))
    }

    fn head(&self, branch: &str) -> Result<usize, Error> {
        self.heads
            .get(branch)
            .copied()
            .ok_or_else(|| Error::Unknown(branch.into()))
    }

    pub fn score(&self, branch: &str) -> Result<&Score, Error> {
        Ok(&self.nodes[self.head(branch)?].score)
    }

    /// Revision numbers belong to one branch. Follow only the first parent
    /// across a merge so the source's same-numbered revisions cannot alias it.
    pub fn revision(&self, branch: &str, revision: u64) -> Result<&Score, Error> {
        let mut node = &self.nodes[self.head(branch)?];
        while node.score.revision() > revision {
            node = &self.nodes[node.parent.ok_or(Error::Revision(revision))?];
        }
        if node.score.revision() != revision {
            return Err(Error::Revision(revision));
        }
        Ok(&node.score)
    }

    pub fn diff(&self, from: &str, to: &str) -> Result<Vec<PatternChange>, Error> {
        Ok(changes(self.score(from)?, self.score(to)?))
    }

    fn ancestors(&self, index: usize) -> BTreeSet<usize> {
        let mut stack = vec![index];
        let mut found = BTreeSet::new();
        while let Some(i) = stack.pop() {
            if found.insert(i) {
                stack.extend(self.nodes[i].parent);
                stack.extend(self.nodes[i].merged);
            }
        }
        found
    }

    fn common_base(&self, target: usize, source: usize) -> Result<&Score, Error> {
        let mut common = self.ancestors(target);
        let incoming = self.ancestors(source);
        common.retain(|id| incoming.contains(id));
        // Parent nodes always predate children. Two incomparable latest common
        // ancestors would make a three-way merge depend on insertion order.
        let &latest = common.last().ok_or(Error::AmbiguousBase)?;
        if !common.is_subset(&self.ancestors(latest)) {
            return Err(Error::AmbiguousBase);
        }
        Ok(&self.nodes[latest].score)
    }

    fn merge(&self, target: usize, source: usize, expected: u64) -> Result<Score, Error> {
        let base = self.common_base(target, source)?;
        let ours = &self.nodes[target].score;
        let theirs = &self.nodes[source].score;
        // Keep a whole pattern together. Combining individual cells could
        // attach a slide or a tie to a different attack without a conflict.
        let mut incoming = Vec::new();
        for (i, original) in base.0.patterns.iter().enumerate() {
            let a = &ours.0.patterns[i].steps;
            let b = &theirs.0.patterns[i].steps;
            if b == &original.steps || a == b {
                continue;
            }
            if a != &original.steps {
                return Err(Error::Diverged(i + 1));
            }
            incoming.push((i, *b));
        }
        Ok(ours.revise(expected, |patterns| {
            for (i, steps) in incoming {
                patterns[i].steps = steps;
            }
            Ok(())
        })?)
    }

    /// Prepare an edit without moving any head. A fork needs no new score.
    fn prepare(&self, op: &Operation) -> Result<Prepared, Error> {
        let index = self.head(&op.branch)?;
        let current = &self.nodes[index].score;
        current.check_edit(op.expected)?;
        let mut merged = None;
        let score = match &op.action {
            Action::Fork { name } => {
                if name.starts_with('-') || !valid_id(name) {
                    return Err(Error::Name(name.clone()));
                }
                if self.heads.contains_key(name) {
                    return Err(Error::Exists(name.clone()));
                }
                return Ok(Prepared::Fork {
                    name: name.clone(),
                    head: index,
                });
            }
            Action::Transform { pattern, change } => {
                current.transform(op.expected, Some(*pattern), *change)?
            }
            Action::Revert { to } => {
                let old = self.revision(&op.branch, *to)?;
                current.revise(op.expected, |patterns| {
                    patterns.clone_from_slice(&old.0.patterns);
                    Ok(())
                })?
            }
            Action::Merge {
                source,
                source_revision,
            } => {
                let other = self.head(source)?;
                self.nodes[other].score.check_edit(*source_revision)?;
                merged = Some(other);
                self.merge(index, other, op.expected)?
            }
        };
        if current
            .0
            .patterns
            .iter()
            .zip(&score.0.patterns)
            .all(|(a, b)| a.steps == b.steps)
        {
            return Err(Error::Unchanged);
        }
        Ok(Prepared::Commit(Node {
            score,
            parent: Some(index),
            merged,
        }))
    }

    pub fn preview(&self, op: &Operation) -> Result<Vec<PatternChange>, Error> {
        let Prepared::Commit(node) = self.prepare(op)? else {
            return Ok(Vec::new());
        };
        Ok(changes(self.score(&op.branch)?, &node.score))
    }

    /// Only validated snapshots become reachable. A failed operation is atomic.
    pub fn apply(&mut self, op: &Operation) -> Result<(), Error> {
        match self.prepare(op)? {
            Prepared::Commit(node) => {
                self.heads.insert(op.branch.clone(), self.nodes.len());
                self.nodes.push(node);
            }
            Prepared::Fork { name, head } => {
                self.heads.insert(name, head);
            }
        }
        Ok(())
    }
}
