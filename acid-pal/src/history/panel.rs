//! Renderer-neutral, read-only view. Keep full identities in every command.
//! Only summaries travel to the panel. Audio and project bytes stay with the host.
use super::{Action, Error, History, Result};
use crate::{
    clock::{BAR, Plan},
    score::Edit,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Audition {
    pub format: String,
    pub first: usize,
    pub last: usize,
    pub rate: u32,
    pub frames: u64,
    pub edge_frames: u32,
    pub crossfade_ms: u32,
    pub a: String,
    pub b: String,
}

fn edit_name(edit: &Edit) -> &'static str {
    match edit {
        Edit::Section { .. } => "Section label",
        Edit::Move { .. } => "Move section",
        Edit::Duplicate { .. } => "Duplicate section",
        Edit::Splice { .. } => "Change bars",
        Edit::Paste { .. } => "Paste phrase",
        Edit::Automate { .. } => "Automation",
        Edit::Order { .. } => "Pattern order",
        Edit::Copy { .. } => "Copy pattern",
        Edit::Write { .. } => "Edit step",
        Edit::Vary { .. } => "Variation",
        Edit::Setup { .. } => "Tempo, swing or wave",
        Edit::Approve { .. } => "Arrangement",
    }
}

impl History {
    pub fn render_for(&self, proposal: &str) -> Option<&Audition> {
        self.records()
            .iter()
            .rev()
            .find_map(|r| match &r.request.action {
                Action::Audition {
                    proposal: id,
                    render,
                } if id == proposal => Some(render),
                _ => None,
            })
    }

    pub(super) fn validate_render(&self, proposal: &str, render: &Audition) -> Result<()> {
        let (_, review) = self.proposal(proposal)?;
        let base = self.current();
        let (first, last) = review.range(base, &self.candidate(proposal)?)?;
        let plan = Plan::new(base, 1, 48000)?;
        let frames = plan.frame(last as u64 * BAR) - plan.frame((first - 1) as u64 * BAR);
        if render.format
            != if review.is_song() {
                "evolution-window-f32le/1"
            } else {
                "evolution-mono-f32le/1"
            }
            || render.rate != 48000
            || render.edge_frames != 96
            || render.crossfade_ms != 8
            || (render.first, render.last, render.frames) != (first, last, frames)
            || [&render.a, &render.b]
                .iter()
                .any(|id| id.len() != 64 || !id.bytes().all(|c| c.is_ascii_hexdigit()))
        {
            return Err(Error::Invalid(
                "invalid audition settings or PCM fingerprints",
            ));
        }
        Ok(())
    }

    /// The historical base, even after a later edit or restore.
    pub fn comparison(&self, id: &str) -> Result<Value> {
        let (stage, review) = self.proposal(id)?;
        let base = self.score(&stage.request.expected)?;
        let candidate = self.candidate(id)?;
        let (first, last) = review.range(base, &candidate)?;
        let mut changed = [false; 5];
        for i in 0..base.bars() {
            let a = base.panel(i);
            let b = candidate.panel(i);
            changed[0] |= a.cutoff_hz != b.cutoff_hz;
            changed[1] |= a.resonance != b.resonance;
            changed[2] |= a.env_mod != b.env_mod;
            changed[3] |= a.decay_ms != b.decay_ms;
            changed[4] |= a.accent != b.accent;
        }
        let lanes = ["Cutoff", "Resonance", "Env Mod", "Decay", "Accent"]
            .into_iter()
            .zip(changed)
            .filter_map(|(name, show)| show.then_some(name))
            .collect::<Vec<_>>();
        let names = |s: &crate::score::Score| {
            s.sections()
                .iter()
                .filter(|section| section.first >= first && section.last <= last)
                .map(|section| section.name.as_str())
                .collect::<Vec<_>>()
                .join(" → ")
        };
        Ok(json!({"base":base.json()?, "candidate":candidate.json()?,
            "packet":serde_json::to_string(review)?, "impact":review.impact(base)?, "first":first, "last":last,
            "before":names(base), "after":names(&candidate), "lanes":lanes,
            "render":self.render_for(id)}))
    }

    /// The hash of the recorded PCM refers to the actual audition buffers.
    /// The score identity and the project head remain independent of it.
    pub fn overview(&self) -> Result<Value> {
        let mut versions = vec![];
        let mut proposals = vec![];
        let version = |id: &str, title: &str, actor: &str| -> Result<Value> {
            let score = self.score(id)?;
            let marks = self
                .checkpoints
                .iter()
                .filter_map(|(name, target)| (target == id).then_some(name))
                .collect::<Vec<_>>();
            let takes = self
                .chain(id)
                .ok()
                .map(super::input::take_count)
                .transpose()?
                .unwrap_or(0);
            Ok(
                json!({"id":id, "title":title, "actor":actor, "marks":marks, "takes":takes,
                "revision":score.revision().to_string(), "bars":score.bars(), "bpm":score.bpm()}),
            )
        };
        versions.push(version(self.initial(), "Original", "import")?);
        for record in self.records() {
            let title = match &record.request.action {
                Action::Edit { edit } => edit_name(edit),
                Action::Capture { .. } => "Session",
                Action::Moment { .. } => "Favourite",
                Action::Promote { .. } => "Promoted take",
                Action::Restore { .. } => "Restored",
                Action::Accept { .. } => "Accepted plan",
                Action::Stage { review } => {
                    let decision = self.decision(&record.id);
                    let status = match decision.map(|d| &d.request.action) {
                        Some(Action::Accept { .. }) => "accepted",
                        Some(_) => "rejected",
                        None if record.request.expected == self.head => "pending",
                        None => "stale",
                    };
                    use crate::score::proposal::{Change, PlanRecipe};
                    let mut item = json!({"id":record.id, "base":record.request.expected, "state":status,
                        "agent":review.actor(), "operation":review.operation_id(), "seed":review.seed(),
                        "note":review.note(), "reviewer":decision.map_or("", |d| d.request.actor.as_str()),
                        "render":self.render_for(&record.id)});
                    if status == "pending"
                        && let PlanRecipe::Song(recipe) = review.recipe()
                        && let Change::Arrange { scenes, .. } | Change::Splice { scenes, .. } =
                            &recipe.change
                    {
                        item["scenes"] = json!(
                            scenes
                                .iter()
                                .map(|s| json!({"first":s.first,"last":s.last,"role":s.role}))
                                .collect::<Vec<_>>()
                        );
                    }
                    proposals.push(item);
                    continue;
                }
                _ => continue,
            };
            let mut entry = version(&record.id, title, &record.request.actor)?;
            entry["parent"] = json!(record.request.expected);
            match &record.request.action {
                Action::Moment { first, last, .. } => {
                    let info = &self.preferences.moments[&record.id];
                    entry["rate"] = json!(info.rate);
                    entry["seed"] = json!(info.seed());
                    entry["moment"] = json!({"first":first, "last":last});
                    entry["title"] = json!(if first == last {
                        format!("Favourite · bar {first}")
                    } else {
                        format!("Favourite · {first}–{last}")
                    });
                }
                Action::Restore { target } => entry["restored"] = json!(target),
                Action::Accept { proposal } => entry["accepted"] = json!(proposal),
                _ => {}
            }
            versions.push(entry);
        }
        let motifs = self.motif_library(None);
        Ok(
            json!({"project":self.project(), "tip":self.tip(),"head":self.head(),
            "picks":self.picks(),"favourite":motifs.first(),"motifs":motifs,
            "versions":versions, "proposals":proposals}),
        )
    }
}
