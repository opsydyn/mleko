//! A review carries a typed recipe pinned to one complete, unmodified score.
//! No agent-supplied replacement score is ever applied to the editor.
use super::{Curve, Error, Score, branches::valid_id};
use serde::{Deserialize, Serialize};

mod arc;
pub(crate) mod evolution;
pub(crate) mod personality;
pub use arc::{Role, Scene};
pub use evolution::Evolution;
pub use personality::Personality;
mod phrase;
mod song;
pub use phrase::{BarChanges, Cell};
pub use song::{Change, Impact, SceneRef, Scope, SongRecipe};
const SONG_FORMAT: &str = "acid-pal/song-review/1";
const FORMAT: &str = "acid-pal/arrangement-review/1";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Contour {
    Rise,
    Retreat,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Recipe {
    pub expected: u64,
    pub operation_id: String,
    pub first: usize,
    pub later: bool,
    pub contour: Contour,
    pub seed: u32,
    pub note: String,
}

// Keep the declared field order of legacy recipes. Their serialized bytes
// participate in the immutable song journal IDs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum PlanRecipe {
    Arrangement(Recipe),
    Song(SongRecipe),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Review {
    format: String,
    base: String,
    actor: String,
    recipe: PlanRecipe,
}

impl Score {
    pub fn propose(&self, actor: &str, recipe: Recipe) -> Result<Review, Error> {
        self.packet(actor, FORMAT, PlanRecipe::Arrangement(recipe))
    }

    pub fn propose_song(&self, actor: &str, recipe: SongRecipe) -> Result<Review, Error> {
        self.packet(actor, SONG_FORMAT, PlanRecipe::Song(recipe))
    }

    fn packet(&self, actor: &str, format: &str, recipe: PlanRecipe) -> Result<Review, Error> {
        let packet = Review {
            format: format.into(),
            base: self.json()?,
            actor: actor.to_owned(),
            recipe,
        };
        packet.preview(self, self.revision())?;
        Ok(packet)
    }
}

impl Review {
    pub fn actor(&self) -> &str {
        &self.actor
    }

    pub fn recipe(&self) -> &PlanRecipe {
        &self.recipe
    }

    pub fn seed(&self) -> Option<u64> {
        match &self.recipe {
            PlanRecipe::Arrangement(r) => Some(r.seed.into()),
            PlanRecipe::Song(r) => r.change.seed(),
        }
    }
    pub fn operation_id(&self) -> &str {
        match &self.recipe {
            PlanRecipe::Arrangement(r) => &r.operation_id,
            PlanRecipe::Song(r) => &r.operation_id,
        }
    }
    pub fn note(&self) -> &str {
        match &self.recipe {
            PlanRecipe::Arrangement(r) => &r.note,
            PlanRecipe::Song(r) => &r.note,
        }
    }
    pub fn is_song(&self) -> bool {
        matches!(self.recipe, PlanRecipe::Song(_))
    }

    /// Calculate only after preview has validated the original and the change.
    pub fn impact(&self, base: &Score) -> Result<Option<Impact>, Error> {
        match &self.recipe {
            PlanRecipe::Song(r) => Ok(Some(
                r.change.impact(base, &self.preview(base, base.revision())?),
            )),
            _ => Ok(None),
        }
    }
    pub fn range(&self, base: &Score, candidate: &Score) -> Result<(usize, usize), Error> {
        let r = match &self.recipe {
            PlanRecipe::Song(r) => return Ok(r.change.range(base)),
            PlanRecipe::Arrangement(r) => r,
        };
        let pair = base
            .sections()
            .windows(2)
            .find(|pair| pair[usize::from(!r.later)].first == r.first)
            .ok_or(Error::Range("missing section pair"))?;
        let (a, b) = (pair[0].first, pair[1].last);
        Ok(if base.clip(a, b).is_ok() && candidate.clip(a, b).is_ok() {
            (a, b)
        } else {
            (1, base.bars())
        })
    }

    pub fn parse(raw: &str) -> Result<Self, Error> {
        if raw.len() > 2 * 1024 * 1024 {
            return Err(Error::Range("review packet size"));
        }
        Ok(serde_json::from_str(raw)?)
    }

    pub fn preview(&self, base: &Score, revision: u64) -> Result<Score, Error> {
        base.check_edit(revision)?;
        if self.format != if self.is_song() { SONG_FORMAT } else { FORMAT }
            || !valid_id(&self.actor)
            || !valid_id(self.operation_id())
            || self.note().trim().is_empty()
            || self.note().chars().count() > 140
            || self.note().chars().any(char::is_control)
        {
            return Err(Error::Range("arrangement review fields"));
        }
        if self.base != base.json()? {
            return Err(Error::Range(
                "review base. Open the exact original score first",
            ));
        }
        let r = match &self.recipe {
            PlanRecipe::Song(r) => {
                base.check_edit(r.expected)?;
                return r.change.apply(base, revision);
            }
            PlanRecipe::Arrangement(r) => r,
        };
        let mut moved = base.move_section(r.expected, r.first, r.later)?;
        let index = base
            .sections()
            .iter()
            .position(|s| s.first == r.first)
            .ok_or(Error::Range("section start"))?;
        let span = &moved.sections()[if r.later { index + 1 } else { index - 1 }];
        let (first, last) = (span.first, span.last);
        // The intermediate score is private. Both operations constitute one
        // human edit, including at the last representable revision.
        moved.0.revision = revision;
        let mut seed = r.seed;
        let mut draw = |n| {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            (seed >> 8) % n
        };
        let (hz, res, acc, shape) = match r.contour {
            Contour::Rise => (
                1150 + draw(1301u32),
                85 + draw(14),
                78 + draw(21),
                Curve::EaseIn,
            ),
            Contour::Retreat => (
                110 + draw(121),
                48 + draw(23),
                32 + draw(24),
                Curve::EaseOut,
            ),
        };
        let result = moved.curve(
            revision,
            first,
            last,
            [
                Some(hz as f64),
                Some(res as f64 / 100.),
                None,
                None,
                Some(acc as f64 / 100.),
            ],
            shape,
        )?;
        if result.order() == base.order()
            && (0..base.bars()).all(|i| result.panel(i) == base.panel(i))
        {
            return Err(Error::Range("proposal has no musical changes"));
        }
        Ok(result)
    }
}
