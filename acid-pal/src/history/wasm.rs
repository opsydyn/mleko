//! A separate editor-side Wasm instance owns the journal. Nothing in the
//! audio renderer calls these functions. Commands carry both optimistic locks.
use super::{Action, Error, History, MAX_BUNDLE, Request, Result, Source, digest};
use crate::score::proposal::{Review, SceneRef, SongRecipe};
use serde::Deserialize;
use std::cell::RefCell;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PersonalityRequest {
    head: String,
    tip: String,
    first: usize,
    last: usize,
    personality: Option<super::personality::Personality>,
    evolution: Option<super::personality::Evolution>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Preview {
    head: String,
    tip: String,
    first: usize,
    last: usize,
    sources: Vec<SceneRef>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Start {
    nonce: [u8; 16],
    document: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Change {
    // Preserve the exact revision in a review from a file, even above 2^53.
    Packet(String),
    Action(Action),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Batch {
    expected: String,
    tip: String,
    actor: String,
    operation: String,
    changes: Vec<Change>,
}

#[derive(Default)]
struct Editor {
    input: Vec<u8>,
    output: Vec<u8>,
    snapshot: Vec<u8>,
    history: Option<History>,
}

impl Editor {
    fn history(&self) -> Result<&History> {
        self.history
            .as_ref()
            .ok_or(Error::Invalid("open a song first"))
    }

    fn install(&mut self, history: History) -> Result<()> {
        let snapshot = history.bundle()?;
        let output = serde_json::to_vec(&history.overview()?)?;
        self.history = Some(history);
        self.snapshot = snapshot;
        self.output = output;
        Ok(())
    }

    fn submit(&mut self, batch: Batch) -> Result<()> {
        let history = self
            .history
            .as_mut()
            .ok_or(Error::Invalid("open a song first"))?;
        if batch.expected != history.head() || batch.tip != history.tip() {
            return Err(Error::Stale(history.head().to_owned()));
        }
        // A named checkpoint with a recording needs a capture and a label.
        // On any error, put back the last fully validated portable snapshot.
        let result = (|| {
            // Publish a pass's markers together. A bad final range rolls
            // back every earlier marker and the shared take.
            let limit = if batch
                .changes
                .iter()
                .all(|c| matches!(c, Change::Action(Action::Moment { .. })))
            {
                16
            } else {
                2
            };
            if !(1..=limit).contains(&batch.changes.len()) {
                return Err(Error::Invalid("invalid change count"));
            }
            let mut retry = None;
            for (i, change) in batch.changes.into_iter().enumerate() {
                let action = match change {
                    Change::Packet(raw) => Action::Stage {
                        review: Review::parse(&raw)?,
                    },
                    Change::Action(action) => action,
                };
                let receipt = history.append(Request {
                    actor: batch.actor.clone(),
                    expected: history.head().to_owned(),
                    operation_id: format!("{}-{i}", batch.operation),
                    action,
                })?;
                // A replayed first marker must never associate a fresh range
                // with an intervening performance that now sits at the tip.
                if retry
                    .replace(receipt.retry)
                    .is_some_and(|r| r != receipt.retry)
                {
                    return Err(Error::Retry);
                }
            }
            let bytes = history.bundle()?;
            self.output = serde_json::to_vec(&history.overview()?)?;
            self.snapshot = bytes;
            Ok(())
        })();
        if result.is_err() {
            self.history = Some(History::from_bundle(&self.snapshot)?);
        }
        result
    }

    fn run(&mut self, op: u32) -> Result<()> {
        match op {
            1 => {
                let start: Start = serde_json::from_slice(&self.input)?;
                self.install(History::new(start.nonce, Source::file(start.document)?)?)?;
            }
            2 => self.install(History::from_bundle(&self.input)?)?,
            3 => self.output.clone_from(&self.snapshot),
            4 => self.submit(serde_json::from_slice(&self.input)?)?,
            5 | 6 => {
                let id =
                    std::str::from_utf8(&self.input).map_err(|_| Error::Invalid("version ID"))?;
                let h = self.history()?;
                self.output = if op == 5 {
                    serde_json::to_vec(&h.comparison(id)?)?
                } else {
                    let score = h.score(id)?.json()?;
                    serde_json::to_vec(
                        &serde_json::json!({"score":score, "chain":h.chain(id).ok()}),
                    )?
                };
            }
            7 => self.output = digest(&self.input).into_bytes(),
            8 => {
                // Compare the entire typed recipe, independently of JSON key order.
                let packet = Review::parse(
                    std::str::from_utf8(&self.input).map_err(|_| Error::Invalid("review UTF-8"))?,
                )?;
                let h = self.history()?;
                packet.preview(h.current(), h.current().revision())?;
                self.output = h
                    .records()
                    .iter()
                    .find(|r| {
                        r.request.expected == h.head()
                            && matches!(&r.request.action,Action::Stage{review} if review==&packet)
                            && h.decision(&r.id).is_none()
                    })
                    .map(|r| r.id.as_bytes().to_vec())
                    .unwrap_or_default();
            }
            12 => {
                let p: PersonalityRequest = serde_json::from_slice(&self.input)?;
                let h = self.history()?;
                if p.head != h.head() || p.tip != h.tip() {
                    return Err(Error::Stale(h.head().into()));
                }
                let (packet, _) = match (p.personality, p.evolution) {
                    (Some(style), None) => style.draft(h, "studio", p.first, p.last, None)?,
                    (None, Some(arc)) => arc.draft(h, "studio", p.first, p.last)?,
                    _ => return Err(Error::Invalid("choose one style or one evolution")),
                };
                self.output = serde_json::to_vec(&packet)?;
            }
            11 => {
                let p: Preview = serde_json::from_slice(&self.input)?;
                let h = self.history()?;
                if h.head() != p.head || h.tip() != p.tip {
                    return Err(Error::Stale(h.head().into()));
                }
                let change = h.splice(p.first, p.last, &p.sources)?;
                let base = h.current();
                let packet = base.propose_song(
                    "studio",
                    SongRecipe {
                        expected: base.revision(),
                        operation_id: format!("Merge-{}-{}", &p.tip[..8], p.first),
                        note: format!(
                            "{} scenes. Review bars {}–{} before applying the whole merge.",
                            p.sources.len(),
                            p.first,
                            p.last
                        ),
                        change,
                    },
                )?;
                let score = packet.preview(base, base.revision())?;
                self.output = serde_json::to_vec(&serde_json::json!({
                    "packet":serde_json::to_string(&packet)?,"base":base.json()?,"candidate":score.json()?
                }))?;
            }
            10 => {
                self.output = serde_json::to_vec(
                    &self
                        .history()?
                        .answers((!self.input.is_empty()).then_some(self.input.as_slice()))?,
                )?
            }
            9 => {
                let (a, b, range): (String, String, Option<(usize, usize)>) =
                    serde_json::from_slice(&self.input)?;
                self.output = serde_json::to_vec(&self.history()?.passage(&a, &b, range)?)?;
            }
            _ => return Err(Error::Invalid("unknown history command")),
        }
        Ok(())
    }
}

thread_local! {
    static EDITOR: RefCell<Editor> = RefCell::new(Editor::default());
}

#[unsafe(no_mangle)]
pub extern "C" fn history_input(n: usize) -> *mut u8 {
    if n > MAX_BUNDLE {
        return std::ptr::null_mut();
    }
    EDITOR.with_borrow_mut(|e| {
        e.input.resize(n, 0);
        e.input.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn history_run(op: u32) -> bool {
    EDITOR.with_borrow_mut(|e| {
        if let Err(error) = e.run(op) {
            e.output = error.to_string().into_bytes();
            return false;
        }
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn history_output() -> *const u8 {
    EDITOR.with_borrow(|e| e.output.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn history_length() -> usize {
    EDITOR.with_borrow(|e| e.output.len())
}
