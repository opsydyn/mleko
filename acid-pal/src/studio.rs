//! Studio renderer. The window owns the controls and the device owns
//! the renderer. Messages, file IO and serialization stay off the audio thread.
#[cfg(feature = "arrangement")]
pub mod chain;
mod monitor;
mod take;
use crate::{
    clock::{Plan, boundary},
    control,
    player::Solo,
    score::{Error, Score, Step, Wave},
};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::Serialize;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering::Relaxed},
    },
    time::Instant,
};
#[cfg(feature = "arrangement")]
pub use take::GestureBar;
pub use take::{MAX_TAKE_BYTES, Take, record};

pub const EVOLUTION: &str = include_str!("../compositions/ap-001/pressure-evolution.json");
pub type Holds = [Option<f64>; 5];

#[derive(Clone, Copy, Default, Serialize)]
pub struct Meter {
    pub frame: u64,
    pub values: [f64; 5],
    pub peak: f32,
    pub callbacks: u64,
    pub min_frames: usize,
    pub max_frames: usize,
    pub over_budget: u64,
    pub long_gaps: u64,
    pub max_gap_us: u64,
    pub max_fill_us: u64,
    pub moves: usize,
    pub overflow: bool,
    pub finished: bool,
}

#[derive(Serialize)]
pub struct Position {
    pub bar: usize,
    pub step: usize,
    pub pattern: usize,
    pub notes: [Step; 16],
}

struct Switches {
    // Each dial has an independent latest target. Stop never queues behind a drag.
    dials: [AtomicU64; 5],
    stop: AtomicBool,
}

pub struct Renderer {
    solo: Solo,
    duet: take::duet::Duet,
    channels: usize,
    rate: u32,
    switches: Arc<Switches>,
    applied: Holds,
    tx: Producer<Meter>,
    meter: Meter,
    recorder: Option<take::Recorder>,
    replay: Option<take::Replay>,
    previous: Option<(Instant, u64)>,
}

pub struct Panel {
    switches: Arc<Switches>,
    rx: Consumer<Meter>,
    last: Meter,
    capture: Option<Consumer<take::Capture>>,
    boundaries: Vec<u64>,
    bars: Vec<(usize, [Step; 16])>,
    pub rate: u32,
    pub frames: u64,
}

pub fn prepare(
    score: &Score,
    wave: Wave,
    rate: u32,
    channels: usize,
    held: Holds,
) -> Result<(Renderer, Panel), Error> {
    if channels == 0 {
        return Err(Error::Range("output channels"));
    }
    let plan = Plan::new(score, 1, rate)?
        .with_wave(wave)
        .with_evolution_voice();
    let boundaries = (0..score.bars() * 16)
        .map(|step| plan.frame(boundary(step, score.swing())))
        .collect();
    let frames = plan.frames();
    let solo = Solo::from_plan(plan);
    let meter = Meter {
        values: solo.panel(),
        ..Meter::default()
    };
    let switches = Arc::new(Switches {
        dials: std::array::from_fn(|_| AtomicU64::new((-1.0_f64).to_bits())),
        stop: AtomicBool::new(false),
    });
    let (tx, rx) = RingBuffer::new(128);
    let bars = score
        .order()
        .into_iter()
        .map(|n| (n, score.patterns()[n - 1].steps))
        .collect();
    let panel = Panel {
        switches: switches.clone(),
        rx,
        last: meter,
        capture: None,
        rate,
        frames,
        boundaries,
        bars,
    };
    panel.set(held)?;
    Ok((
        Renderer {
            solo,
            duet: take::duet::Duet::new(rate, frames),
            channels,
            rate,
            switches,
            applied: [None; 5],
            tx,
            meter,
            recorder: None,
            replay: None,
            previous: None,
        },
        panel,
    ))
}

impl Panel {
    pub fn set(&self, held: Holds) -> Result<(), Error> {
        for (index, value) in held.iter().enumerate() {
            control::validated(index, *value, self.rate)?;
        }
        for (slot, value) in self.switches.dials.iter().zip(held) {
            slot.store(value.unwrap_or(-1.).to_bits(), Relaxed);
        }
        Ok(())
    }

    pub fn stop(&self) {
        self.switches.stop.store(true, Relaxed);
    }

    /// The latest window snapshot, without consuming the next display peak.
    pub fn last_read(&self) -> Meter {
        self.last
    }

    pub fn read(&mut self) -> Meter {
        self.last.peak = 0.;
        // Only consume the messages already available at the start of this poll.
        for _ in 0..self.rx.slots() {
            if let Ok(mut next) = self.rx.pop() {
                next.peak = next.peak.max(self.last.peak);
                self.last = next;
            }
        }
        self.last
    }

    pub fn position(&self) -> Position {
        let frame = self.last.frame.saturating_sub(1);
        let index = self
            .boundaries
            .partition_point(|&f| f <= frame)
            .saturating_sub(1);
        let bar = index / 16;
        Position {
            bar: bar + 1,
            step: index % 16 + 1,
            pattern: self.bars[bar].0,
            notes: self.bars[bar].1,
        }
    }
}

impl Renderer {
    /// One block of the actual device callback, also used by the headless checks.
    pub fn fill(&mut self, out: &mut [f32]) {
        if self.meter.finished || out.is_empty() || !out.len().is_multiple_of(self.channels) {
            out.fill(0.);
            return;
        }
        let started = Instant::now();
        let frames = out.len() / self.channels;
        let budget = frames as u64 * 1_000_000_000 / u64::from(self.rate);
        let meter = &mut self.meter;
        if let Some((then, previous_budget)) = self.previous.replace((started, budget)) {
            let gap = started.duration_since(then).as_nanos() as u64;
            meter.long_gaps += u64::from(gap > 2 * previous_budget);
            meter.max_gap_us = meter.max_gap_us.max(gap / 1000);
        }
        self.render_block(out);
        let meter = &mut self.meter;
        meter.values = self.solo.panel();
        meter.min_frames = if meter.callbacks == 0 {
            frames
        } else {
            meter.min_frames.min(frames)
        };
        meter.max_frames = meter.max_frames.max(frames);
        meter.callbacks += 1;
        let cost = started.elapsed().as_nanos() as u64;
        meter.over_budget += u64::from(cost > budget);
        meter.max_fill_us = meter.max_fill_us.max(cost / 1000);
        // Leave a slot for the terminal state if the window is asleep.
        if (meter.finished || self.tx.slots() > 1) && self.tx.push(*meter).is_ok() {
            meter.peak = 0.;
        }
    }

    // The block operation is shared with the worklet. System timing and
    // window notifications belong only to the device driver above.
    fn render_block(&mut self, out: &mut [f32]) {
        self.render_guided(out, [None; 5])
    }

    // Automation is the lowest-priority live input. Record only the merged
    // targets that reach the voice, including a manual takeover or release.
    fn render_guided(&mut self, out: &mut [f32], guided: Holds) {
        let meter = &mut self.meter;
        let stopping = self.switches.stop.load(Relaxed);
        if stopping {
            if let Some(record) = &mut self.recorder {
                record.stop(self.solo.position());
            }
            self.solo.stop();
        } else {
            for (index, slot) in self.switches.dials.iter().enumerate() {
                let raw = f64::from_bits(slot.load(Relaxed));
                let target = (raw >= 0.).then_some(raw).or(guided[index]);
                if target != self.applied[index] && self.solo.control(index, target).is_ok() {
                    if let Some(record) = &mut self.recorder {
                        record.write(self.solo.position(), index, target);
                    }
                    self.applied[index] = target;
                }
            }
        }
        let start = self.solo.position();
        if !stopping && let Some(replay) = &mut self.replay {
            replay.fill(&mut self.solo, out, self.channels);
            meter.moves = replay.cursor;
        } else {
            self.solo.fill_channels(out, self.channels);
        }
        self.duet
            .mix(start, out, self.channels, stopping, self.recorder.as_mut());
        if !stopping && self.replay.is_some() {
            meter.moves += self.duet.mixer.played();
        }
        for frame in out.chunks_exact_mut(self.channels) {
            // A multichannel interface gets the mono signal on outputs 1 and 2 only.
            if self.channels > 2 {
                frame[2..].fill(0.);
            }
            meter.peak = meter.peak.max(frame[0].abs());
        }
        meter.frame = self.solo.position();
        meter.finished = self.solo.finished();
        if let Some(record) = &mut self.recorder {
            record.publish(meter);
        }
    }
}
