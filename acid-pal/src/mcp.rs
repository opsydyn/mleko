//! Local, project-scoped MCP. Agent inputs are typed musical operations.
//! No tool can take a filesystem path, switch actors, merge or unlock.
mod audio;
mod control;
mod jam;
mod protocol;
mod schema;

use crate::{Result, branch::store::Store};
use acid_pal::score::{
    Transform,
    branches::{Action, Agent, Operation, Record, head_agent, valid_id},
    proposal::{Change, Recipe, Review, Scope, SongRecipe},
    studio::{self, Proposal, Request},
};
use clap::Subcommand;
use control::Switch;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{io, path::PathBuf};

#[derive(Subcommand)]
pub(super) enum Command {
    /// Run one newline-delimited JSON-RPC session on stdin and stdout.
    Serve {
        project: PathBuf,
        /// Operator-assigned identity. Use a separate name per agent.
        #[arg(long)]
        actor: String,
    },
    /// Read an operator's versioned song, rehearse and export pending alternatives.
    Jam {
        project: PathBuf,
        #[arg(long)]
        actor: String,
    },
    /// Stop all agent edits and renders for a project, including across restarts.
    Kill { project: PathBuf },
    /// Allow fresh requests after a local kill. Score locks still apply.
    Resume { project: PathBuf },
}

impl Command {
    pub(super) fn run(self) -> Result<()> {
        let jam = matches!(self, Self::Jam { .. });
        match self {
            Self::Serve { project, actor } | Self::Jam { project, actor } => {
                if !valid_id(&actor) {
                    return Err("use 1–64 letters, digits, '-' or '_' for the actor".into());
                }
                let server = Server {
                    root: project.canonicalize()?,
                    actor,
                    jam,
                };
                if jam {
                    crate::history_cli::open(&server.root)?;
                } else {
                    server.open()?;
                }
                protocol::serve(&server, io::stdin().lock(), io::stdout().lock())?;
            }
            Self::Kill { project } => Switch::set(&project, false)?,
            Self::Resume { project } => Switch::set(&project, true)?,
        }
        Ok(())
    }
}

struct Server {
    jam: bool,
    root: PathBuf,
    actor: String,
}

#[derive(Deserialize)]
#[serde(tag = "tool", content = "args", deny_unknown_fields)]
enum Call {
    #[serde(rename = "studio.inspect")]
    Inspect {},
    #[serde(rename = "instrument.inspect")]
    Instrument {},
    #[serde(rename = "pattern.read")]
    Read { branch: String, pattern: usize },
    #[serde(rename = "composition.fork")]
    Fork {
        name: String,
        expected: u64,
        operation_id: String,
    },
    #[serde(rename = "pattern.transform")]
    Transform {
        branch: String,
        expected: u64,
        operation_id: String,
        pattern: usize,
        change: Transform,
        note: String,
    },
    #[serde(rename = "composition.diff")]
    Diff { branch: String },
    #[serde(rename = "audio.analyse")]
    Analyse(audio::Audition),
    #[serde(rename = "audio.render")]
    Render(audio::Audition),
    #[serde(rename = "arrangement.propose")]
    Arrange(Recipe),
    #[serde(rename = "song.propose")]
    Song(SongRecipe),
    #[serde(rename = "composition.submit")]
    Submit {
        expected: u64,
        proposals: Vec<Proposal>,
        bar: Option<usize>,
    },
}

impl Server {
    fn open(&self) -> Result<Store> {
        let store = Store::open(&self.root)?;
        let main = store.project.score("main")?;
        if store.records.len() > studio::MAX_RECORDS
            || main.revision() > (1 << 53) - 1 - studio::MAX_RECORDS as u64
        {
            return Err("use a project within the studio history and revision limits".into());
        }
        store.archive()?.check_size()?;
        Ok(store)
    }

    fn call(&self, name: &str, args: Value) -> Result<Value> {
        if self.jam {
            return self.jam_call(name, args);
        }
        let call: Call = serde_json::from_value(json!({"tool":name,"args":args}))?;
        let gate = Switch::read(&self.root)?;
        let store = self.open()?;
        let main = store.project.score("main")?;
        // A musical operation costs no audio. Only the requested rendering
        // or a legacy Variations submission needs the full playback budget.
        match call {
            Call::Inspect {} => {
                let branches: Vec<_> = store
                    .project
                    .branches()
                    .map(|(name, revision)| {
                        let agent = head_agent(&store.records, name).map(|a| &a.actor);
                        json!({"branch":name,"revision":revision,"agent":agent})
                    })
                    .collect();
                Ok(json!({
                    "actor":self.actor, "agents_enabled":gate.enabled, "locked":main.locked(),
                    "revision":main.revision(), "operations":store.records.len(), "branches":branches,
                    "bpm":main.bpm(), "swing":main.swing(), "order":main.order(),
                    "patterns":main.patterns().len(),"sections":main.sections()
                }))
            }
            Call::Instrument {} => Ok(serde_json::to_value(studio::instrument(main))?),
            Call::Read { branch, pattern } => {
                let score = store.project.score(&branch)?;
                let cells = pattern
                    .checked_sub(1)
                    .and_then(|i| score.patterns().get(i))
                    .ok_or("invalid stored pattern number")?;
                let bars: Vec<_> = score
                    .order()
                    .iter()
                    .enumerate()
                    .filter(|(_, n)| **n == pattern)
                    .map(|(i, _)| i + 1)
                    .collect();
                Ok(json!({
                    "branch":branch, "revision":score.revision(), "pattern":pattern, "bars":bars,
                    "cutoff_hz":cells.cutoff_hz, "steps":cells.steps
                }))
            }
            Call::Diff { branch } => {
                let view = studio::compare(store.archive()?, &branch)?;
                Ok(
                    json!({"branch":branch,"main_revision":main.revision(),"revision":view.source_revision,
                    "agent":view.agent,"conflict":view.conflict,"changes":view.changes}),
                )
            }
            Call::Analyse(spec) => {
                gate.check(&self.root)?;
                self.audio(&store, gate, spec, false)
            }
            _ if main.locked() => Err("track is locked".into()),
            Call::Arrange(recipe) => {
                gate.check(&self.root)?;
                let packet = main.propose(&self.actor, recipe)?;
                let candidate = packet.preview(main, main.revision())?;
                let (first, last) = packet.range(main, &candidate)?;
                studio::audition_plan(&main.clip(first, last)?)?;
                gate.check(&self.root)?;
                Ok(json!({"status":"awaiting_human_review","review":packet}))
            }
            Call::Song(recipe) => {
                gate.check(&self.root)?;
                let packet = main.propose_song(&self.actor, recipe)?;
                let result = song_review(main, &packet)?;
                gate.check(&self.root)?;
                Ok(result)
            }
            Call::Fork {
                name,
                expected,
                operation_id,
            } => {
                let op = Operation {
                    branch: "main".into(),
                    expected,
                    action: Action::Fork { name },
                };
                self.edit(store, gate, op, operation_id, None)
            }
            Call::Transform {
                branch,
                expected,
                operation_id,
                pattern,
                change,
                note,
            } => {
                match change {
                    Transform::Vary { seed, .. } | Transform::Mutate { seed, .. }
                        if seed > (1 << 53) - 1 =>
                    {
                        return Err("use an MCP seed within the safe integer range".into());
                    }
                    _ => (),
                }
                let op = Operation {
                    branch,
                    expected,
                    action: Action::Transform { pattern, change },
                };
                self.edit(store, gate, op, operation_id, Some(note))
            }
            Call::Submit {
                expected,
                proposals,
                bar,
            } => self.submit(store, gate, expected, proposals, bar),
            Call::Render(spec) => {
                gate.check(&self.root)?;
                self.audio(&store, gate, spec, true)
            }
        }
    }

    fn edit(
        &self,
        store: Store,
        gate: Switch,
        operation: Operation,
        operation_id: String,
        note: Option<String>,
    ) -> Result<Value> {
        gate.check(&self.root)?;
        let agent = Agent {
            actor: self.actor.clone(),
            operation_id,
            note,
        };
        if let Some(previous) = store.records.iter().find(|r| {
            r.agent
                .as_ref()
                .is_some_and(|a| a.actor == agent.actor && a.operation_id == agent.operation_id)
        }) {
            if previous.operation != operation || previous.agent.as_ref() != Some(&agent) {
                return Err("operation ID already used for a different request".into());
            }
            let revision = operation.expected
                + u64::from(matches!(operation.action, Action::Transform { .. }));
            return Ok(
                json!({"id":previous.id,"branch":previous.target(),"revision":revision,"replayed":true}),
            );
        }
        let id = store.records.len() + 1;
        if id > studio::MAX_RECORDS {
            return Err("studio history is full".into());
        }
        let record = Record {
            version: 2,
            id,
            operation,
            agent: Some(agent),
        };
        record.check(&store.records)?;
        let branch = record.target().to_owned();
        let mut archive = store.archive()?;
        archive
            .history
            .push(serde_json::to_string_pretty(&record)? + "\n");
        archive.check_size()?;
        let _guard = gate.guard(&self.root)?;
        let revision = store.publish(record)?;
        Ok(json!({"id":id,"branch":branch,"revision":revision,"replayed":false}))
    }

    fn submit(
        &self,
        store: Store,
        gate: Switch,
        expected: u64,
        proposals: Vec<Proposal>,
        bar: Option<usize>,
    ) -> Result<Value> {
        gate.check(&self.root)?;
        if !(1..=3).contains(&proposals.len()) {
            return Err("submit one to three branches".into());
        }
        let mut ids = Vec::new();
        for p in &proposals {
            let record = store
                .records
                .iter()
                .rev()
                .find(|r| r.target() == p.branch)
                .filter(|r| r.agent.as_ref().is_some_and(|a| a.actor == self.actor))
                .ok_or("submit only your own edited branches")?;
            ids.push(record.id.to_string());
        }
        if let Some(bar) = bar {
            // One fully reviewed shared pattern per packet. Do not lose other
            // edits, even edits to slots that aren't in the playing order.
            let [source] = proposals.as_slice() else {
                return Err("select one branch for a song review".into());
            };
            let main = store.project.score("main")?;
            let preview = studio::compare(store.archive()?, &source.branch)?;
            if preview.source_revision != Some(source.revision) || preview.conflict.is_some() {
                return Err("stale or conflicting branch".into());
            }
            let [change] = preview.changes.as_slice() else {
                return Err("select a branch changing one pattern".into());
            };
            if !change.bars.contains(&bar) {
                return Err("choose a bar playing the changed pattern".into());
            }
            let agent = preview
                .agent
                .filter(|a| a.actor == self.actor)
                .ok_or("missing agent")?;
            let candidate =
                acid_pal::score::Score::parse(&preview.candidate.ok_or("no candidate")?)?;
            let packet = main.propose_song(
                &self.actor,
                SongRecipe {
                    expected,
                    operation_id: agent.operation_id,
                    note: agent.note.ok_or("missing listening note")?,
                    change: Change::Pattern {
                        bar,
                        scope: Scope::Shared,
                        steps: candidate.patterns()[change.pattern - 1].steps,
                    },
                },
            )?;
            if packet.preview(main, expected)?.json()? != candidate.json()? {
                return Err("proposal cannot represent this merge".into());
            }
            let mut view = song_review(main, &packet)?;
            let n = store.records.len();
            let name = format!("song-{n}-{}-{bar}.review.json", ids[0]);
            view["file"] = gate
                .artifact(&self.root, n, &name, &serde_json::to_vec(&packet)?)?
                .into();
            view["proposals"] = json!(proposals);
            return Ok(view);
        }
        let view = studio::transact(
            store.archive()?,
            Request::Proposals {
                expected,
                proposals: proposals.clone(),
            },
        )?;
        let packet = json!({"format":"acid-pal-review-v1","archive":view.archive,
            "expected":expected,"proposals":proposals});
        let n = store.records.len();
        let name = format!("review-{n}-{}.acid.json", ids.join("-"));
        let path = gate.artifact(&self.root, n, &name, &serde_json::to_vec(&packet)?)?;
        Ok(
            json!({"file":path,"main_revision":expected,"proposals":proposals,
            "status":"awaiting_human_review"}),
        )
    }
}

fn song_review(main: &acid_pal::score::Score, packet: &Review) -> Result<Value> {
    let candidate = packet.preview(main, main.revision())?;
    let (first, last) = packet.range(main, &candidate)?;
    let window = acid_pal::audition::Window::new(main, first, last)?;
    Ok(
        json!({"status":"awaiting_human_review","review":packet,"impact":packet.impact(main)?,
        "window":window,"frames":window.end-window.start,"rate":acid_pal::audition::RATE}),
    )
}
