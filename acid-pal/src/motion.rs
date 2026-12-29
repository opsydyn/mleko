//! Native playback of a saved Steps performance. Notes and patch come
//! from the paired score. Only the movement transport is read here.
use crate::{
    control::{self, Lane},
    score::Error,
    voice::Settings,
};
use serde::Deserialize;

#[derive(Deserialize)]
struct Document {
    format: String,
    order: Vec<u8>,
    take: Take,
}

#[derive(Deserialize)]
struct Take {
    format: String,
    rate: u32,
    bar: usize,
    frames: u64,
    initial: [Option<f64>; 5],
    moves: Vec<(u64, usize, Option<f64>)>,
}

struct Change {
    offset: u64,
    index: usize,
    target: Option<f64>,
    coefficient: Option<f64>,
}

impl Change {
    fn apply(&self, lanes: &mut [Lane; 5], panel: Settings, ramp: u32) {
        lanes[self.index].set(self.index, panel, self.coefficient, self.target, ramp);
    }
}

pub(crate) struct Track {
    pub end: u64,
    initial: Vec<Change>,
    moves: Vec<Change>,
    starts: Vec<u64>,
    pass: usize,
    cursor: usize,
    ramp: u32,
    lanes: [Lane; 5],
}

impl Track {
    pub fn parse(
        json: &str,
        rate: u32,
        bars: usize,
        source_frames: u64,
        full_end: u64,
        starts: Vec<u64>,
    ) -> Result<Self, Error> {
        let invalid = Error::Range("Steps motion or matching order");
        if json.len() > 4 * 1024 * 1024 {
            return Err(invalid);
        }
        let doc: Document = serde_json::from_str(json)?;
        let take = doc.take;
        if doc.format != "acid-pal/steps-take/1"
            || take.format != "acid-pal/pressure/1"
            || take.rate != 48000
            || take.bar != 1
            || doc.order.len().max(1) != bars
            || bars > 16
            || doc.order.iter().any(|&n| !(1..=8).contains(&n))
            || take.frames == 0
            || take.frames > source_frames
            || take.moves.len() > 32768
        {
            return Err(invalid);
        }
        let convert = |frame: u64| (frame * u64::from(rate) + 24000) / 48000;
        let end = if take.frames == source_frames {
            full_end
        } else {
            if starts.len() > 1 {
                return Err(Error::Range("a shortened take requires one pass"));
            }
            convert(take.frames).min(full_end)
        };
        let mut initial = Vec::with_capacity(5);
        for (index, target) in take.initial.into_iter().enumerate() {
            initial.push(Change {
                offset: 0,
                index,
                target,
                coefficient: control::validated(index, target, rate)?,
            });
        }
        let mut moves: Vec<Change> = Vec::with_capacity(take.moves.len());
        let mut last = 0;
        for (frame, index, target) in take.moves {
            if frame < last || frame >= take.frames {
                return Err(invalid);
            }
            last = frame;
            let offset = convert(frame).min(end - 1);
            let change = Change {
                offset,
                index,
                target,
                coefficient: control::validated(index, target, rate)?,
            };
            // Rounding can put multiple messages on one device frame.
            // Coalesce them now to bound work to five updates per frame.
            if let Some(previous) = moves
                .iter_mut()
                .rev()
                .take_while(|m| m.offset == offset)
                .find(|m| m.index == index)
            {
                *previous = change;
            } else {
                moves.push(change);
            }
        }
        Ok(Self {
            end,
            initial,
            moves,
            starts,
            pass: 0,
            cursor: 0,
            ramp: rate / 200,
            lanes: [Lane::default(); 5],
        })
    }

    pub fn advance(&mut self, frame: u64, panel: Settings) -> Settings {
        if self.starts.get(self.pass + 1) == Some(&frame) {
            self.pass += 1;
        }
        let offset = frame - self.starts[self.pass];
        if offset == 0 {
            self.cursor = 0;
            self.lanes = [Lane::default(); 5];
            for change in &self.initial {
                change.apply(&mut self.lanes, panel, 0);
            }
        }
        while let Some(change) = self.moves.get(self.cursor) {
            if change.offset != offset {
                break;
            }
            change.apply(&mut self.lanes, panel, self.ramp);
            self.cursor += 1;
        }
        control::read(&mut self.lanes, panel)
    }
}
