//! A portable copy of the exact root and ordered records. Never round-trip
//! these through a JavaScript number (legacy seeds and revisions are u64).
use super::{Error, History, Record, Result, Root};
use serde::{Deserialize, Serialize};

const FORMAT: &str = "acid-pal/song-bundle/1";
pub const MAX_BUNDLE: usize = 64 * 1024 * 1024;
const MAX_CHANGES: usize = 2048;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Bundle<R, C> {
    format: String,
    root: R,
    changes: C,
    tip: String,
}

impl History {
    pub fn tip(&self) -> &str {
        self.records.last().map_or(self.initial(), |r| &r.id)
    }

    pub fn bundle(&self) -> Result<Vec<u8>> {
        if self.records.len() > MAX_CHANGES {
            return Err(Error::Invalid("portable history exceeds 2048 changes"));
        }
        let bytes = serde_json::to_vec(&Bundle {
            format: FORMAT.to_owned(),
            root: &self.root,
            changes: &self.records,
            tip: self.tip().to_owned(),
        })?;
        if bytes.len() > MAX_BUNDLE {
            return Err(Error::Invalid("portable history exceeds 64 MiB"));
        }
        Ok(bytes)
    }

    pub fn from_bundle(input: &[u8]) -> Result<Self> {
        if input.len() > MAX_BUNDLE {
            return Err(Error::Invalid("portable history exceeds 64 MiB"));
        }
        let packet: Bundle<Root, Vec<Record>> = serde_json::from_slice(input)?;
        if packet.format != FORMAT || packet.changes.len() > MAX_CHANGES {
            return Err(Error::Invalid("invalid song bundle format or length"));
        }
        let mut history = Self::open(packet.root)?;
        for record in packet.changes {
            history.replay(record)?;
        }
        if history.tip() != packet.tip {
            return Err(Error::Invalid("incomplete song bundle"));
        }
        Ok(history)
    }
}
