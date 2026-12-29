//! Human-operated history. No history write or decision is exposed over MCP.
use crate::{
    Result,
    branch::store::{Store, publish},
};
use acid_pal::{
    history::{Action, History, MAX_BUNDLE, MAX_DOCUMENT, Record, Request, Source},
    score::proposal::Review,
};
use clap::{Args, Subcommand};
use serde_json::{Value, json};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};

#[derive(Args)]
pub(super) struct HistoryArgs {
    project: PathBuf,
    #[command(subcommand)]
    command: Command,
}

#[derive(Args)]
struct WriteArgs {
    /// Full song version from status. A numeric score revision is insufficient.
    #[arg(long)]
    expect: String,
    /// Operator label, independent of the author of an MCP proposal.
    #[arg(long)]
    actor: String,
    /// Unique per operator. Repeat unchanged to recover a lost receipt.
    #[arg(long)]
    id: String,
}

#[derive(Subcommand)]
enum Command {
    /// Import a score, Chain project or legacy pattern project into a new directory.
    Init {
        input: PathBuf,
        /// Pattern project branch to use as the initial score (default main).
        #[arg(long)]
        branch: Option<String>,
    },
    /// Import a portable song history into a new directory without changing IDs.
    Import {
        input: PathBuf,
        /// Require a strict continuation of this previously exported bundle.
        #[arg(long)]
        after: Option<PathBuf>,
    },
    /// Verify the entire history and show the current head, checkpoints and reviews.
    Status,
    /// Print the verified history as JSON Lines.
    Log,
    /// Export the current score, an earlier version, a staged candidate or its review.
    Export {
        output: PathBuf,
        #[arg(long, conflicts_with_all = ["candidate", "review"])]
        at: Option<String>,
        /// Write a portable history for Chain Studio, including every decision and version.
        #[arg(long, conflicts_with_all = ["candidate", "review", "chain", "at", "branches"])]
        bundle: bool,
        /// Write the original Chain project bytes for an imported or captured version.
        #[arg(long, conflicts_with_all = ["candidate", "review"])]
        chain: bool,
        /// Recover the original pattern base and all journal files in a new directory.
        #[arg(long, conflicts_with_all = ["chain", "candidate", "review", "at"])]
        branches: bool,
        #[arg(long, conflicts_with = "review")]
        candidate: Option<String>,
        #[arg(long)]
        review: Option<String>,
    },
    /// Give the current song a permanent name.
    Checkpoint {
        name: String,
        #[command(flatten)]
        write: WriteArgs,
    },
    /// Apply one Chain Studio edit from JSON, such as a section move or lane ramp.
    Edit {
        input: PathBuf,
        #[command(flatten)]
        write: WriteArgs,
    },
    /// Attach a saved Chain project with this exact score, including its recordings.
    Capture {
        input: PathBuf,
        #[command(flatten)]
        write: WriteArgs,
    },
    /// Validate an arrangement review and stage its candidate without changing the song.
    Stage {
        input: PathBuf,
        #[command(flatten)]
        write: WriteArgs,
    },
    /// Explicit human approval of a staged proposal ID after audition.
    Accept {
        proposal: String,
        #[command(flatten)]
        write: WriteArgs,
    },
    /// Decline a staged proposal and retain the current song.
    Reject {
        proposal: String,
        #[command(flatten)]
        write: WriteArgs,
    },
    /// Record an explicit listening choice for two saved moments. Pass "clear" to withdraw it.
    Prefer {
        a: String,
        b: String,
        choice: String,
        #[arg(long)]
        tip: String,
        #[command(flatten)]
        write: WriteArgs,
    },
    /// Append a new version from a checkpoint name or full version ID.
    Restore {
        target: String,
        #[command(flatten)]
        write: WriteArgs,
    },
}

fn document(path: &Path) -> Result<String> {
    let mut raw = String::new();
    File::open(path)?
        .take(MAX_DOCUMENT as u64 + 1)
        .read_to_string(&mut raw)?;
    if raw.len() > MAX_DOCUMENT {
        return Err("document exceeds 24 MiB".into());
    }
    Ok(raw)
}

fn init(root: &Path, input: &Path, branch: Option<String>) -> Result<History> {
    let source = if input.is_dir() {
        let (base, files) = Store::source(input)?;
        let history = files
            .iter()
            .map(fs::read_to_string)
            .collect::<std::io::Result<_>>()?;
        Source::Branches {
            base,
            history,
            branch: branch.unwrap_or_else(|| "main".into()),
        }
    } else {
        if branch.is_some() {
            return Err("--branch requires a pattern project directory".into());
        }
        Source::file(document(input)?)?
    };
    let mut project = [0; 16];
    getrandom::fill(&mut project)?;
    let history = History::new(project, source)?;
    persist(root, history)
}

fn persist(root: &Path, history: History) -> Result<History> {
    let bytes = serde_json::to_vec(history.root())?;
    fs::create_dir(root)?;
    fs::create_dir(root.join("changes"))?;
    let dir = root.join("changes");
    for (i, record) in history.records().iter().enumerate() {
        publish(
            root,
            &dir.join(filename(i + 1)),
            &serde_json::to_vec(record)?,
        )?;
    }
    sync_dir(&dir)?;
    publish(root, &root.join("project.json"), &bytes)?;
    sync_dir(root)?;
    Ok(history)
}

fn sync_dir(dir: &Path) -> Result<()> {
    #[cfg(unix)]
    File::open(dir)?.sync_all()?;
    Ok(())
}

fn filename(n: usize) -> String {
    format!("{n:08}.json")
}

fn read_bundle(input: &Path) -> Result<History> {
    let mut bytes = vec![];
    File::open(input)?
        .take(MAX_BUNDLE as u64 + 1)
        .read_to_end(&mut bytes)?;
    Ok(History::from_bundle(&bytes)?)
}

pub(crate) fn open(root: &Path) -> Result<History> {
    let path = root.join("project.json");
    let changes = root.join("changes");
    if !path.symlink_metadata()?.is_file() || !changes.symlink_metadata()?.is_dir() {
        return Err("expected a regular project file and changes directory".into());
    }
    let mut history = History::open(serde_json::from_slice(&fs::read(path)?)?)?;
    let mut files = fs::read_dir(changes)?.collect::<std::io::Result<Vec<_>>>()?;
    files.sort_by_key(|entry| entry.file_name());
    for (i, entry) in files.into_iter().enumerate() {
        if !entry.file_type()?.is_file() || entry.file_name() != filename(i + 1).as_str() {
            return Err(format!("invalid history, expected {}", filename(i + 1)).into());
        }
        let record = serde_json::from_slice(&fs::read(entry.path())?)?;
        history.replay(record)?;
    }
    Ok(history)
}

fn check_output(root: &Path, output: &Path) -> Result<()> {
    let parent = output
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    if parent.canonicalize()?.starts_with(root.canonicalize()?) {
        return Err("choose an output outside the song project".into());
    }
    Ok(())
}

fn export_branches(source: &Source, output: &Path) -> Result<()> {
    let Source::Branches { base, history, .. } = source else {
        return Err("this project did not start from a pattern journal".into());
    };
    fs::create_dir(output)?;
    let dir = output.join("history");
    fs::create_dir(&dir)?;
    File::create_new(output.join("base.json"))?.write_all(base.as_bytes())?;
    for (i, record) in history.iter().enumerate() {
        File::create_new(dir.join(filename(i + 1)))?.write_all(record.as_bytes())?;
    }
    Ok(())
}

fn export(output: &Path, bytes: &[u8]) -> Result<()> {
    File::create_new(output)?.write_all(bytes)?;
    Ok(())
}

// Keep large embedded projects and base scores out of the status and activity views.
fn summary(record: &Record) -> Value {
    let action = match &record.request.action {
        Action::Stage { review } => {
            json!({"kind":"stage", "agent":review.actor(), "recipe":review.recipe()})
        }
        Action::Promote { first, last } => json!({"kind":"promote","first":first,"last":last}),
        Action::Capture { .. } => json!({"kind":"capture"}),
        Action::Moment { first, last, .. } => json!({"kind":"moment","first":first,"last":last}),
        other => json!(other),
    };
    json!({"id":record.id, "previous":record.previous, "base":record.request.expected,
        "actor":record.request.actor, "operation_id":record.request.operation_id, "action":action,
        "result":record.result})
}

fn status(history: &History) -> Value {
    let mut proposals = Vec::new();
    for r in history.records() {
        if let Action::Stage { review } = &r.request.action {
            let decision = history.decision(&r.id);
            let state = match decision.map(|d| &d.request.action) {
                Some(Action::Accept { .. }) => "accepted",
                Some(_) => "rejected",
                None if r.request.expected == history.head() => "pending",
                None => "stale",
            };
            proposals.push(json!({"proposal":r.id, "base":r.request.expected,
                "candidate":r.result, "state":state, "agent":review.actor(), "recipe":review.recipe(),
                "decision":decision.map(summary), "render":history.render_for(&r.id)}));
        }
    }
    let motifs = history.motif_library(None);
    json!({"project":history.project(), "initial":history.initial(), "head":history.head(),
        "last_record":history.records().last().map(|r| &r.id),
        "revision":history.current().revision().to_string(), "locked":history.current().locked(),
        "bars":history.current().bars(), "changes":history.records().len(),
        "favourite":motifs.first(),"motifs":motifs,
        "chain":history.chain(history.head()).is_ok(), "checkpoints":history.checkpoints(), "proposals":proposals})
}

impl HistoryArgs {
    pub(super) fn run(self) -> Result<()> {
        let root = &self.project;
        if let Command::Init { input, branch } = self.command {
            let history = init(root, &input, branch)?;
            println!("{}", status(&history));
            return Ok(());
        }
        if let Command::Import { input, after } = self.command {
            let returned = read_bundle(&input)?;
            if let Some(path) = after {
                let sent = read_bundle(&path)?;
                // Both files have replayed. Each record ID binds the full previous chain.
                let next = returned.records().get(sent.records().len());
                if !next.is_some_and(|r| r.previous == sent.tip()) {
                    return Err("return must extend the exact sent history (unchanged, older or divergent file)".into());
                }
            }
            let history = persist(root, returned)?;
            println!("{}", status(&history));
            return Ok(());
        }
        let mut history = open(root)?;
        let (write, action) = match self.command {
            Command::Init { .. } | Command::Import { .. } => unreachable!(),
            Command::Status => {
                println!("{}", status(&history));
                return Ok(());
            }
            Command::Log => {
                for r in history.records() {
                    println!("{}", summary(r));
                }
                return Ok(());
            }
            Command::Export {
                output,
                at,
                bundle,
                chain,
                branches,
                candidate,
                review,
            } => {
                check_output(root, &output)?;
                if bundle {
                    return export(&output, &history.bundle()?);
                }
                if branches {
                    return export_branches(history.source(), &output);
                }
                let target = at.as_deref().unwrap_or(history.head());
                if chain {
                    return export(&output, history.chain(target)?.as_bytes());
                }
                let data = if let Some(id) = candidate {
                    history.candidate(&id)?.json()?
                } else if let Some(id) = review {
                    serde_json::to_string(history.proposal(&id)?.1)?
                } else {
                    history.score(target)?.json()?
                };
                return export(&output, (data + "\n").as_bytes());
            }
            Command::Checkpoint { name, write } => (write, Action::Checkpoint { name }),
            Command::Edit { input, write } => (
                write,
                Action::Edit {
                    edit: serde_json::from_str(&document(&input)?)?,
                },
            ),
            Command::Capture { input, write } => (
                write,
                Action::Capture {
                    document: document(&input)?,
                },
            ),
            Command::Stage { input, write } => (
                write,
                Action::Stage {
                    review: Review::parse(&document(&input)?)?,
                },
            ),
            Command::Accept { proposal, write } => (write, Action::Accept { proposal }),
            Command::Reject { proposal, write } => (write, Action::Reject { proposal }),
            Command::Prefer {
                a,
                b,
                choice,
                tip,
                write,
            } => {
                let preferred = match choice.as_str() {
                    "a" => Some(a.clone()),
                    "b" => Some(b.clone()),
                    "clear" => None,
                    _ => return Err("choose a, b or clear".into()),
                };
                (
                    write,
                    Action::Preference {
                        a,
                        b,
                        preferred,
                        tip,
                    },
                )
            }
            Command::Restore { target, write } => (write, Action::Restore { target }),
        };
        let receipt = history.append(Request {
            expected: write.expect,
            actor: write.actor,
            operation_id: write.id,
            action,
        })?;
        let record = &history.records()[receipt.index];
        if !receipt.retry {
            let dir = root.join("changes");
            publish(
                root,
                &dir.join(filename(receipt.index + 1)),
                &serde_json::to_vec(record)?,
            )?;
            sync_dir(&dir)?;
        }
        println!(
            "{}",
            json!({"id":record.id, "head":history.head(), "result":record.result,
            "revision":history.current().revision().to_string(), "retry":receipt.retry})
        );
        Ok(())
    }
}
