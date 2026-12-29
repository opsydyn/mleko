//! Prepare live note packets only on the editor side. A handoff can extend
//! the exact open journal with proposals, never votes or score edits.
use super::{Action, Error, History, Result};
use crate::score::Step;
use serde_json::{Value, json};

pub(super) fn pack(step: Step) -> u16 {
    match step {
        Step::Rest => 0,
        Step::Tie => 1,
        Step::Note {
            pitch,
            gate,
            accent,
            slide,
        } => pitch as u16 | (gate as u16) << 8 | (accent as u16) << 12 | (slide as u16) << 13,
    }
}

impl History {
    pub fn answers(&self, incoming: Option<&[u8]>) -> Result<Vec<Value>> {
        if self.current().locked() {
            return Ok(vec![]);
        }
        let loaded;
        let (book, start) = if let Some(bytes) = incoming {
            loaded = History::from_bundle(bytes)?;
            let n = self.records().len();
            let added = loaded
                .records()
                .get(n..)
                .ok_or(Error::Invalid("older handoff"))?;
            if loaded.head() != self.head()
                || !(1..=3).contains(&added.len())
                || added[0].previous != self.tip()
                || !added
                    .iter()
                    .all(|r| matches!(r.request.action, Action::Stage { .. }))
            {
                return Err(Error::Invalid(
                    "expected 1–3 new plans on this exact history",
                ));
            }
            (&loaded, n)
        } else {
            (self, 0)
        };
        let mut replies = vec![];
        for record in book.records()[start..].iter().rev() {
            let Action::Stage { review } = &record.request.action else {
                continue;
            };
            if record.request.expected != self.head()
                || book.decision(&record.id).is_some()
                || !review.is_song()
            {
                continue;
            }
            let score = book.candidate(&record.id)?;
            let Some(impact) = review.impact(self.current())? else {
                continue;
            };
            if impact.last - impact.first >= 8 {
                continue;
            }
            let span = impact.first - 1..impact.last;
            if !span
                .clone()
                .any(|i| score.pattern(i).steps != self.current().pattern(i).steps)
            {
                continue;
            }
            let bars: Vec<_> = span.map(|i| score.pattern(i).steps).collect();
            let packet: Vec<_> = bars.iter().flatten().copied().map(pack).collect();
            replies.push(json!({"id":record.id,"name":review.operation_id(),"first":impact.first,"bars":bars,"packet":packet}));
            if replies.len() == 3 {
                break;
            }
        }
        Ok(replies)
    }
}
