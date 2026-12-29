//! The local, human-operated composition CLI. No audio backend or model required.
mod edit;
pub(crate) mod store;

use super::{Audition, Result, render, save};
use acid_pal::score::{
    Step,
    branches::{Action, Operation, PatternChange},
};
use clap::{Args, Subcommand};
pub(super) use edit::Edit;
use std::path::PathBuf;
use store::Store;

#[derive(Args)]
pub(super) struct Branch {
    /// Directory holding the base score and history.
    project: PathBuf,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Start a new project with an independent copy of a validated score.
    Init { input: PathBuf },
    /// Show each branch and its current score revision.
    List,
    /// Print the replayed operation history as JSON Lines.
    Log,
    /// Branch from a specific head without changing its score.
    Fork {
        name: String,
        #[arg(long, default_value = "main")]
        from: String,
        #[arg(long)]
        expect: u64,
    },
    /// Edit one stored pattern. Use --preview before the transform name to inspect it first.
    Transform {
        branch: String,
        #[arg(long)]
        preview: bool,
        #[command(flatten)]
        edit: Edit,
    },
    /// Compare two heads by pattern, affected bars and changed steps.
    Diff {
        from: String,
        to: String,
        #[arg(long)]
        json: bool,
    },
    /// Preview a three-way merge. Only --approve advances the receiving branch.
    Merge {
        source: String,
        #[arg(long, default_value = "main")]
        into: String,
        /// Expected revision of the receiving branch.
        #[arg(long)]
        expect: u64,
        /// Reviewed revision of the incoming branch.
        #[arg(long)]
        source_rev: u64,
        #[arg(long)]
        approve: bool,
    },
    /// Restore a previous score as a new revision on this branch.
    Revert {
        branch: String,
        #[arg(long)]
        expect: u64,
        #[arg(long)]
        to: u64,
        #[arg(long)]
        preview: bool,
    },
    /// Write an ordinary v1 score. Defaults to the current head.
    Export {
        branch: String,
        output: PathBuf,
        #[arg(long)]
        revision: Option<u64>,
    },
    /// Audition a branch through the regular 24-bit offline renderer.
    Render {
        branch: String,
        output: PathBuf,
        #[arg(long, default_value_t = 48000)]
        rate: u32,
        #[command(flatten)]
        audition: Audition,
    },
}

fn cell(step: Step) -> String {
    match step {
        Step::Rest => "rest".into(),
        Step::Tie => "tie".into(),
        Step::Note {
            pitch,
            accent,
            gate,
            slide,
        } => {
            let name = [
                "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
            ][usize::from(pitch % 12)];
            format!(
                "{name}{} ({pitch}) gate={gate}/12 accent={accent} slide={slide}",
                pitch / 12 - 1
            )
        }
    }
}

fn show(changes: &[PatternChange]) {
    if changes.is_empty() {
        println!("No pattern changes");
    }
    for change in changes {
        println!("pattern={} bars={:?}", change.pattern, change.bars);
        for step in &change.steps {
            println!(
                "  {:02}  {}  ->  {}",
                step.step,
                cell(step.before),
                cell(step.after)
            );
        }
    }
}

impl Branch {
    pub(super) fn run(self) -> Result<()> {
        let store = match &self.command {
            Command::Init { input } => Store::init(&self.project, input)?,
            _ => Store::open(&self.project)?,
        };
        let project = &store.project;
        let (branch, expected, action, preview) = match self.command {
            Command::Init { .. } | Command::List => {
                for (name, revision) in project.branches() {
                    println!("branch={name} revision={revision}");
                }
                return Ok(());
            }
            Command::Log => {
                for record in store.records {
                    println!("{}", serde_json::to_string(&record)?);
                }
                return Ok(());
            }
            Command::Export {
                branch,
                output,
                revision,
            } => {
                store.check_output(&output)?;
                let score = match revision {
                    Some(n) => project.revision(&branch, n)?,
                    None => project.score(&branch)?,
                };
                return save(score.clone(), &output);
            }
            Command::Render {
                branch,
                output,
                rate,
                audition,
            } => {
                store.check_output(&output)?;
                return render(audition.plan(project.score(&branch)?, rate)?, &output);
            }
            Command::Diff { from, to, json } => {
                let changes = project.diff(&from, &to)?;
                let before = project.score(&from)?.revision();
                let after = project.score(&to)?.revision();
                if json {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&serde_json::json!({
                            "from":from, "from_revision":before, "to":to, "to_revision":after, "patterns":changes
                        }))?
                    );
                } else {
                    println!("{from}@{before} -> {to}@{after}");
                    show(&changes);
                }
                return Ok(());
            }
            Command::Fork { name, from, expect } => (from, expect, Action::Fork { name }, false),
            Command::Transform {
                branch,
                edit,
                preview,
            } => (
                branch,
                edit.expect,
                Action::Transform {
                    pattern: edit.pattern,
                    change: edit.change(),
                },
                preview,
            ),
            Command::Revert {
                branch,
                expect,
                to,
                preview,
            } => (branch, expect, Action::Revert { to }, preview),
            Command::Merge {
                source,
                into,
                expect,
                source_rev,
                approve,
            } => (
                into,
                expect,
                Action::Merge {
                    source,
                    source_revision: source_rev,
                },
                !approve,
            ),
        };
        let op = Operation {
            branch,
            expected,
            action,
        };
        if preview {
            let changes = project.preview(&op)?;
            println!(
                "Preview for {}@{} (no changes saved)",
                op.branch, op.expected
            );
            show(&changes);
            if matches!(op.action, Action::Merge { .. }) {
                println!("To merge, repeat this command with --approve");
            }
            return Ok(());
        }
        store.commit(op)
    }
}
