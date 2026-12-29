//! A take is a score snapshot and the control changes the voice actually heard.
//! The audio callback owns a preallocated log until the last rendered sample.
pub(super) mod duet;
mod mixer;
use super::{Holds, Panel, Renderer, prepare};
use crate::{
    clock::Plan,
    control,
    player::Solo,
    score::{Error, Score, Wave},
};
use rtrb::{Producer, PushError, RingBuffer};
use serde::{Deserialize, Serialize};

#[cfg(feature = "arrangement")]
pub(super) mod punch;

const CAPACITY: usize = 65_536;
pub const MAX_TAKE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Move {
    frame: u64,
    index: usize,
    #[serde(deserialize_with = "Option::deserialize")]
    value: Option<f64>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
enum Format {
    #[serde(rename = "acid-pal/studio-take/1")]
    Evolution,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Document {
    format: Format,
    score: Score,
    wave: Wave,
    rate: u32,
    // Stop cancels future note events at this exact frame, then fades.
    #[serde(deserialize_with = "Option::deserialize")]
    stop_frame: Option<u64>,
    moves: Vec<Move>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    monitor: Vec<duet::Note>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    mix: Vec<mixer::Change>,
}

#[derive(Clone, Debug)]
pub struct Take {
    document: Document,
    frames: u64,
}

pub(super) struct Capture {
    take: Take,
    overflow: bool,
}

pub(super) struct Recorder {
    data: Option<Capture>,
    tx: Producer<Capture>,
}

pub fn record(
    score: &Score,
    wave: Wave,
    rate: u32,
    channels: usize,
    held: Holds,
) -> Result<(Renderer, Panel), Error> {
    let (mut output, mut panel) = prepare(score, wave, rate, channels, held)?;
    let (tx, rx) = RingBuffer::new(1);
    let mut moves = vec![Move::default(); CAPACITY];
    moves.clear();
    let take = Take {
        document: Document {
            format: Format::Evolution,
            score: score.clone(),
            wave,
            rate,
            stop_frame: None,
            moves,
            monitor: Vec::with_capacity(duet::LIMIT),
            mix: Vec::with_capacity(mixer::CAPACITY),
        },
        frames: panel.frames,
    };
    output.recorder = Some(Recorder {
        data: Some(Capture {
            take,
            overflow: false,
        }),
        tx,
    });
    panel.capture = Some(rx);
    Ok((output, panel))
}

impl Recorder {
    pub(super) fn write(&mut self, frame: u64, index: usize, value: Option<f64>) {
        if let Some(data) = &mut self.data {
            if data.take.document.moves.len() == CAPACITY {
                data.overflow = true;
            } else {
                data.take.document.moves.push(Move {
                    frame,
                    index,
                    value,
                });
            }
        }
    }

    pub(super) fn stop(&mut self, frame: u64) {
        if let Some(data) = &mut self.data {
            data.take.document.stop_frame.get_or_insert(frame);
        }
    }

    pub(super) fn publish(&mut self, meter: &mut super::Meter) {
        if let Some(data) = &mut self.data {
            meter.moves = data.take.move_count() + data.take.mix_count();
            meter.overflow = data.overflow;
            data.take.frames = meter.frame;
        }
        // Transfer ownership only once. Even a failed push must not free a
        // score or move list on the device thread.
        if meter.finished
            && let Some(data) = self.data.take()
            && let Err(PushError::Full(data)) = self.tx.push(data)
        {
            self.data = Some(data);
        }
    }
}

impl Panel {
    /// Move the finished recording out of the callback, independent of UI polling.
    pub fn take(&mut self) -> Option<Result<Take, Error>> {
        let data = self.capture.as_mut()?.pop().ok()?;
        if data.overflow {
            return Some(Err(Error::Range(
                "take exceeds control, monitor or mixer capacity",
            )));
        }
        Some(Ok(data.take))
    }
}

impl Take {
    /// Only after the audio thread has handed back the captured pass.
    #[cfg(feature = "arrangement")]
    pub(super) fn with_order(
        mut self,
        order: &[usize],
        added: &[[crate::score::Step; 16]],
    ) -> Result<Self, Error> {
        if order != self.score().order() {
            self.document.score = self.score().performance(order, added)?;
        }
        Ok(self)
    }

    pub fn parse(json: &str) -> Result<Self, Error> {
        if json.len() > MAX_TAKE_BYTES {
            return Err(Error::Range("studio take size"));
        }
        let doc = serde_json::from_str::<Document>(json)?;
        let frames = Plan::new(&doc.score, 1, doc.rate)?.frames();
        if doc.moves.len() > CAPACITY || doc.stop_frame.is_some_and(|at| at >= frames) {
            return Err(Error::Range("studio take duration or capacity"));
        }
        duet::validate(&doc.monitor, doc.stop_frame, frames)?;
        mixer::validate(&doc.mix, doc.stop_frame, frames)?;
        let mut last = None;
        for change in &doc.moves {
            let key = (change.frame, change.index);
            if change.frame >= doc.stop_frame.unwrap_or(frames) || last.is_some_and(|k| key <= k) {
                return Err(Error::Range("studio take move order or position"));
            }
            control::validated(change.index, change.value, doc.rate)?;
            last = Some(key);
        }
        let length = doc
            .stop_frame
            .map_or(frames, |at| frames.min(at + u64::from(doc.rate / 200)));
        Ok(Self {
            document: doc,
            frames: length,
        })
    }

    pub fn json(&self) -> Result<String, Error> {
        Ok(serde_json::to_string(&self.document)?)
    }

    pub fn score(&self) -> &Score {
        &self.document.score
    }
    pub fn wave(&self) -> Wave {
        self.document.wave
    }
    pub fn rate(&self) -> u32 {
        self.document.rate
    }
    pub fn frames(&self) -> u64 {
        self.frames
    }
    pub fn stop_frame(&self) -> Option<u64> {
        self.document.stop_frame
    }
    pub fn move_count(&self) -> usize {
        self.document.moves.len()
    }

    pub fn replay(&self, rate: u32, channels: usize) -> Result<(Renderer, Panel), Error> {
        self.replay_part(rate, channels, 0)
    }

    pub fn mix_count(&self) -> usize {
        self.document.mix.len()
    }

    pub fn monitor_count(&self) -> usize {
        self.document.monitor.len()
    }

    /// 0 performance mix, 1 original Astra line, 2 isolated monitor.
    pub fn replay_part(
        &self,
        rate: u32,
        channels: usize,
        part: usize,
    ) -> Result<(Renderer, Panel), Error> {
        if part > 2 {
            return Err(Error::Range("unknown take part"));
        }
        let (mut output, mut panel) =
            prepare(self.score(), self.wave(), rate, channels, [None; 5])?;
        let source = u64::from(self.rate());
        let convert = |frame: u64| (frame * u64::from(rate) + source / 2) / source;
        let stop = self
            .document
            .stop_frame
            .map(|frame| convert(frame).min(panel.frames));
        let end = stop.unwrap_or(panel.frames);
        if let Some(frame) = stop {
            panel.frames = panel.frames.min(frame + u64::from(rate / 200));
        }
        let mut moves: Vec<Prepared> = Vec::with_capacity(self.move_count());
        for &change in &self.document.moves {
            if end == 0 {
                break;
            }
            let frame = convert(change.frame).min(end - 1);
            let item = Prepared {
                change: Move { frame, ..change },
                coefficient: control::validated(change.index, change.value, rate)?,
            };
            // Two adjacent source movements can round onto one output sample.
            if let Some(prev) = moves
                .iter_mut()
                .rev()
                .take_while(|m| m.change.frame == frame)
                .find(|m| m.change.index == change.index)
            {
                *prev = item;
            } else {
                moves.push(item);
            }
        }
        let notes = self
            .document
            .monitor
            .iter()
            .copied()
            .map(|mut note| {
                note.frame = convert(note.frame).min(end);
                note
            })
            .collect();
        output.duet.load(notes, panel.frames, part);
        output.duet.mixer.load(
            self.document
                .mix
                .iter()
                .copied()
                .map(|mut change| {
                    change.frame = convert(change.frame).min(end);
                    change
                })
                .collect(),
        );
        output.replay = Some(Replay {
            moves,
            cursor: 0,
            stop,
            #[cfg(feature = "arrangement")]
            punch: None,
        });
        Ok((output, panel))
    }
}

struct Prepared {
    change: Move,
    coefficient: Option<f64>,
}

pub(super) struct Replay {
    moves: Vec<Prepared>,
    pub(super) cursor: usize,
    stop: Option<u64>,
    #[cfg(feature = "arrangement")]
    pub(super) punch: Option<punch::Punch>,
}

impl Replay {
    /// Split at source events even when the new device has a different period.
    pub(super) fn fill(&mut self, solo: &mut Solo, mut out: &mut [f32], channels: usize) {
        while !out.is_empty() {
            let at = solo.position();
            if self.stop == Some(at) {
                solo.stop();
                self.stop = None;
            }
            #[cfg(feature = "arrangement")]
            if let Some(p) = &mut self.punch {
                p.apply(solo, at);
            }
            while let Some(item) = self.moves.get(self.cursor) {
                if item.change.frame != at {
                    break;
                }
                self.cursor += 1;
                #[cfg(feature = "arrangement")]
                if self.punch.as_ref().is_some_and(|p| p.replaces(item.change)) {
                    continue;
                }
                solo.recorded(item.change.index, item.change.value, item.coefficient);
            }
            let frames = out.len() / channels;
            let next = self
                .moves
                .get(self.cursor)
                .map(|m| m.change.frame)
                .or(self.stop);
            let count = next.map_or(frames, |frame| frames.min((frame - at) as usize));
            #[cfg(feature = "arrangement")]
            let count = self.punch.as_mut().map_or(count, |p| p.split(at, count));
            let (block, tail) = out.split_at_mut(count * channels);
            solo.fill_channels(block, channels);
            out = tail;
        }
    }
}

/// Recorded commands only, grouped on the original sample clock. A release
/// counts as a move but has no numeric target.
#[cfg(feature = "arrangement")]
#[derive(Clone, Copy, Debug, Default, Serialize)]
pub struct GestureBar {
    pub held: Holds,
    /// Target immediately before the next downbeat. None follows the score.
    pub exit: Holds,
    pub start: u64,
    pub end: u64,
    pub moves: [usize; 5],
    pub releases: [usize; 5],
    pub range: [Option<[f64; 2]>; 5],
}
#[cfg(feature = "arrangement")]
impl Take {
    pub fn complete_gestures(&self) -> Result<Vec<GestureBar>, Error> {
        use crate::clock::BAR;
        let plan = Plan::new(self.score(), 1, self.rate())?;
        let limit = self.stop_frame().unwrap_or(self.frames());
        let held = self.downbeat_holds(&plan);
        let mut moves = self.document.moves.iter().peekable();
        let mut bars = Vec::new();
        for i in 0..self.score().bars() as u64 {
            let end = plan.frame((i + 1) * BAR);
            if end > limit {
                break;
            }
            let mut bar = GestureBar {
                held: held[i as usize],
                exit: held[i as usize],
                start: plan.frame(i * BAR),
                end,
                ..Default::default()
            };
            while let Some(m) = moves.next_if(|m| m.frame < end) {
                bar.moves[m.index] += 1;
                bar.exit[m.index] = m.value;
                if let Some(v) = m.value {
                    let [lo, hi] = bar.range[m.index].get_or_insert([v, v]);
                    *lo = lo.min(v);
                    *hi = hi.max(v);
                } else {
                    bar.releases[m.index] += 1;
                }
            }
            bars.push(bar);
        }
        Ok(bars)
    }
}
