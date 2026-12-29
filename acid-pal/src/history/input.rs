//! Read-only imports. A project stores its original source, including legacy history.
use super::{Error, Result};
use crate::score::{
    Curve, Phrase, Score,
    branches::{Project, Record},
    proposal::Review,
};
use serde::{Deserialize, Serialize};

pub const MAX_DOCUMENT: usize = 24 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Source {
    Score {
        document: String,
    },
    Chain {
        document: String,
    },
    Branches {
        branch: String,
        base: String,
        history: Vec<String>,
    },
}

impl Source {
    pub fn file(document: String) -> Result<Self> {
        #[derive(Deserialize)]
        struct Header {
            format: Option<String>,
        }
        if document.len() > MAX_DOCUMENT {
            return Err(Error::Invalid("source exceeds 24 MiB"));
        }
        match serde_json::from_str::<Header>(&document)?.format.as_deref() {
            None => Ok(Self::Score { document }),
            Some("acid-pal/chain-project/1") => Ok(Self::Chain { document }),
            _ => Err(Error::Invalid("expected a score or Chain project")),
        }
    }

    pub(super) fn score(&self) -> Result<Score> {
        match self {
            Self::Score { document } if document.len() <= MAX_DOCUMENT => {
                Ok(Score::parse(document)?)
            }
            Self::Score { .. } => Err(Error::Invalid("score exceeds 24 MiB")),
            Self::Chain { document } => chain_score(document),
            Self::Branches {
                branch,
                base,
                history,
            } => {
                let mut project = Project::new(Score::parse(base)?);
                let mut records = Vec::new();
                for line in history {
                    let record: Record = serde_json::from_str(line)?;
                    record.check(&records)?;
                    project.apply(&record.operation)?;
                    records.push(record);
                }
                Ok(project.score(branch)?.clone())
            }
        }
    }
}

// Mirror player/chain-project.ts. The original bytes stay intact for re-export.
// In particular, never route the embedded u64 score revisions through a JS number.
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Chain {
    format: String,
    name: String,
    score: String,
    #[serde(deserialize_with = "Option::deserialize")]
    take: Option<String>,
    #[serde(deserialize_with = "Option::deserialize")]
    alternate: Option<String>,
    #[serde(deserialize_with = "Option::deserialize")]
    phrase: Option<String>,
    #[serde(deserialize_with = "Option::deserialize")]
    review: Option<String>,
    side_b: bool,
    first: usize,
    last: usize,
    bar: usize,
    pattern: usize,
    step: usize,
    lane: usize,
    #[serde(rename = "seed")]
    _seed: u32,
    held: [Option<f64>; 5],
    #[serde(rename = "curve")]
    _curve: Curve,
    #[serde(rename = "eco")]
    _eco: bool,
    #[serde(rename = "small")]
    _small: bool,
}

pub(super) fn chain_score(document: &str) -> Result<Score> {
    if document.len() > MAX_DOCUMENT {
        return Err(Error::Invalid("Chain project exceeds 24 MiB"));
    }
    let p: Chain = serde_json::from_str(document)?;
    let score = Score::parse(&p.score)?;
    if p.format != "acid-pal/chain-project/1"
        || p.name.encode_utf16().count() > 255
        || p.score.len() > 1024 * 1024
        || !(1..=score.bars()).contains(&p.bar)
        || !(1..=score.patterns().len()).contains(&p.pattern)
        || !(1..=16).contains(&p.step)
        || p.lane >= 5
        || !(1..=p.last).contains(&p.first)
        || p.last > score.bars()
        || (p.alternate.is_some() && p.take.is_none())
        || (p.side_b && p.alternate.is_none())
        || (p.review.is_some() && p.take.is_some())
    {
        return Err(Error::Invalid(
            "invalid Chain project controls or attachments",
        ));
    }
    for (lane, hold) in p.held.into_iter().enumerate() {
        crate::control::validated(lane, hold, 48_000)?;
    }
    if let Some(phrase) = p.phrase {
        Phrase::parse(&phrase)?;
    }
    if let Some(packet) = p.review {
        Review::parse(&packet)?.preview(&score, score.revision())?;
    }
    if let Some(raw) = p.take {
        #[cfg(feature = "session")]
        validate_takes(&score, &raw, p.alternate.as_deref())?;
        #[cfg(not(feature = "session"))]
        {
            drop(raw);
            return Err(Error::Invalid(
                "build with --features session to validate saved takes",
            ));
        }
    }
    Ok(score)
}

#[cfg(feature = "session")]
fn validate_takes(score: &Score, raw: &str, alternate: Option<&str>) -> Result<()> {
    use crate::studio::Take;
    let a = Take::parse(raw)?;
    let captured = a.score().json()?;
    score.verify_performance(a.score())?;
    if let Some(raw) = alternate {
        let b = Take::parse(raw)?;
        if captured != b.score().json()?
            || a.rate() != b.rate()
            || a.frames() != b.frames()
            || a.stop_frame() != b.stop_frame()
            || a.wave() != b.wave()
        {
            return Err(Error::Invalid("incompatible take pair"));
        }
    }
    Ok(())
}

pub(super) fn take_count(document: &str) -> Result<u8> {
    #[derive(Deserialize)]
    struct Parts {
        take: Option<serde::de::IgnoredAny>,
        alternate: Option<serde::de::IgnoredAny>,
    }
    let parts: Parts = serde_json::from_str(document)?;
    Ok(u8::from(parts.take.is_some()) + u8::from(parts.alternate.is_some()))
}

#[cfg(feature = "arrangement")]
pub(super) fn promote(base: &Score, document: &str, first: usize, last: usize) -> Result<Score> {
    let take = active_take(document)?;
    let points = take.to_score(take.score().revision(), first, last)?;
    Ok(base.promote_range(&points, first, last)?)
}
#[cfg(not(feature = "arrangement"))]
pub(super) fn promote(_: &Score, _: &str, _: usize, _: usize) -> Result<Score> {
    Err(Error::Invalid(
        "build with --features arrangement to promote takes",
    ))
}

#[cfg(feature = "session")]
pub(super) fn check_moment(
    document: &str,
    first: usize,
    last: usize,
) -> Result<super::preferences::Passage> {
    use crate::clock::{BAR, Plan};
    use crate::score::Step;
    let take = active_take(document)?;
    if first == 0 || last < first || last > take.score().bars() {
        return Err(Error::Invalid("invalid moment range"));
    }
    let plan = Plan::new(take.score(), 1, take.rate())
        .map_err(|_| Error::Invalid("invalid take clock"))?;
    if plan.frame(last as u64 * BAR) > take.stop_frame().unwrap_or(take.frames()) {
        return Err(Error::Invalid("moment needs complete recorded bars"));
    }
    // Use the performed pattern, which can differ from the backing score.
    // Preserve internal slides but never borrow a landing outside the row.
    let figure = (first..=last).find_map(|bar| {
        let row = take.score().pattern(bar - 1);
        if row.outgoing_slide().is_some() {
            return None;
        }
        let mut pitches = row.steps.iter().filter_map(|s| match s {
            Step::Note { pitch, .. } => Some(*pitch),
            _ => None,
        });
        let root = pitches.next()?;
        (pitches.clone().count() >= 2 && pitches.any(|p| p != root)).then_some((bar, row.steps))
    });
    Ok(super::preferences::Passage {
        bars: last - first + 1,
        rate: take.rate(),
        figure,
    })
}

#[cfg(not(feature = "session"))]
pub(super) fn check_moment(_: &str, _: usize, _: usize) -> Result<super::preferences::Passage> {
    Err(Error::Invalid("build with session to capture a moment"))
}

#[cfg(feature = "session")]
pub(super) fn active_take(document: &str) -> Result<crate::studio::Take> {
    let p: Chain = serde_json::from_str(document)?;
    let raw = p.take.ok_or(Error::Invalid("session has no take"))?;
    Ok(crate::studio::Take::parse(&raw)?)
}
