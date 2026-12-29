//! Resolve source IDs against the verified parent, including during journal replay.
use super::{Error, History, Result};
use crate::score::proposal::{Change, PlanRecipe, SceneRef};
use std::collections::BTreeMap;

impl History {
    pub fn splice(&self, first: usize, last: usize, sources: &[SceneRef]) -> Result<Change> {
        if !(2..=8).contains(&sources.len()) {
            return Err(Error::Invalid("choose 2–8 whole scenes"));
        }
        let mut scores = BTreeMap::new();
        let mut names = vec![];
        let mut scenes = vec![];
        let mut steps = vec![];
        let mut previous = 0;
        for src in sources {
            let id = src.proposal.as_str();
            let (stage, review) = self.proposal(id)?;
            if stage.request.expected != self.head() || self.decision(id).is_some() {
                return Err(Error::Invalid(
                    "scene needs a pending proposal on the current version",
                ));
            }
            let PlanRecipe::Song(recipe) = review.recipe() else {
                return Err(Error::Invalid("expected a song proposal"));
            };
            let (Change::Arrange {
                scenes: available, ..
            }
            | Change::Splice {
                scenes: available, ..
            }) = &recipe.change
            else {
                return Err(Error::Invalid("expected an arrangement or scene merge"));
            };
            let scene = available
                .iter()
                .find(|s| s.first == src.first)
                .ok_or(Error::Invalid("choose the first bar of a complete scene"))?;
            if scene.first <= previous {
                return Err(Error::Invalid("choose ordered non-overlapping scenes"));
            }
            previous = scene.last;
            let score = match scores.entry(id) {
                std::collections::btree_map::Entry::Occupied(e) => e.into_mut(),
                std::collections::btree_map::Entry::Vacant(e) => e.insert(self.candidate(id)?),
            };
            steps.extend((scene.first - 1..scene.last).map(|i| score.pattern(i).steps));
            scenes.push(scene.clone());
            names.push(review.operation_id().into());
        }
        if scores.len() < 2 || !scenes.iter().any(|s| (s.first, s.last) == (first, last)) {
            return Err(Error::Invalid(
                "combine different proposals and focus one full scene",
            ));
        }
        Ok(Change::Splice {
            first,
            last,
            sources: sources.to_vec(),
            names,
            scenes,
            steps,
        })
    }
}
