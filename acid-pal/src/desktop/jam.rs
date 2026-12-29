//! Chain Studio's native device adapter. WebKit exchanges commands and
//! snapshots only. The audio thread owns the same Chain as the web worklet.
mod audio;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod webkit;

use acid_pal::{
    score::Score,
    studio::{
        Holds, MAX_TAKE_BYTES, Take,
        chain::{Chain, bridge},
    },
};
use audio::{Ack, Command, Completion, Signals};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    sync::{
        Arc,
        atomic::{
            AtomicBool, AtomicU32, AtomicU64,
            Ordering::{Acquire, Relaxed, Release},
        },
    },
    time::{Duration, Instant},
};

// One full input poll from ports.rs fits between two callbacks.
const QUEUE: usize = 256;
type Packet = [f64; 90];

#[derive(Deserialize)]
struct Envelope {
    id: u64,
    #[serde(flatten)]
    request: Request,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
enum Request {
    Start(Box<Start>),
    Read,
    Stop,
    Close,
    Set {
        index: usize,
        value: Option<f64>,
    },
    Mix {
        index: usize,
        value: Option<f64>,
    },
    Cue {
        mode: u8,
        #[serde(default)]
        pattern: usize,
    },
    Answer {
        slot: u8,
        packet: Vec<u16>,
    },
    MidiMode {
        mode: u8,
        #[serde(default)]
        figures: Vec<Figure>,
    },
    Midi {
        status: u8,
        pitch: u8,
        velocity: u8,
        age_ms: f64,
    },
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Figure {
    bar: u16,
    packet: [u16; 16],
}

#[derive(Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    Play,
    Record,
    Replay,
    Punch,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Punch {
    first: usize,
    last: usize,
    lane: usize,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Start {
    mode: Mode,
    document: String,
    held: Holds,
    mix: Option<[f64; 11]>,
    punch: Option<Punch>,
    requested: u32,
}

impl Start {
    fn build(&self, rate: u32) -> Result<Chain, String> {
        let mut run = match self.mode {
            Mode::Play | Mode::Record => {
                if self.document.len() > 1024 * 1024 {
                    return Err("Score exceeds 1 MiB.".into());
                }
                let score = Score::parse(&self.document).map_err(|e| e.to_string())?;
                let wave = score.wave();
                Chain::new(score, wave, rate, self.mode == Mode::Record)
            }
            Mode::Replay => {
                let take = Take::parse(&self.document).map_err(|e| e.to_string())?;
                Chain::replay(&take, rate)
            }
            Mode::Punch => {
                let take = Take::parse(&self.document).map_err(|e| e.to_string())?;
                if rate != take.rate() {
                    return Err(format!(
                        "Punch needs the recording rate of {} Hz. Output is at {rate} Hz.",
                        take.rate()
                    ));
                }
                let p = self.punch.as_ref().ok_or("Missing punch range.")?;
                let mut run =
                    Chain::punch(&take, p.first, p.last, p.lane).map_err(|e| e.to_string())?;
                let &target = self.held.get(p.lane).ok_or("Invalid punch lane.")?;
                run.punch_move(p.lane, target).map_err(|e| e.to_string())?;
                return Ok(run);
            }
        }
        .map_err(|e| e.to_string())?;
        run.set(self.held).map_err(|e| e.to_string())?;
        if self.mode != Mode::Replay
            && let Some(mix) = self.mix
        {
            for (index, value) in mix.into_iter().enumerate() {
                run.mix_control(index, Some(value))
                    .map_err(|e| e.to_string())?;
            }
        }
        Ok(run)
    }
}

#[derive(Default)]
pub(super) struct Jam {
    live: Option<Live>,
}

struct Live {
    id: u64,
    _stream: cpal::Stream,
    panel: Panel,
}

impl Jam {
    pub(super) fn dispatch(&mut self, raw: &str) -> Result<String, String> {
        if raw.len() > 2 * MAX_TAKE_BYTES + 4096 {
            return Err("Session message is too large.".into());
        }
        let Envelope { id, request } =
            serde_json::from_str(raw).map_err(|_| "Invalid Chain Studio command.")?;
        if let Request::Start(start) = request {
            if self.active() {
                return Err("Close the previous pass before starting another.".into());
            }
            return self.open(id, *start);
        }
        if matches!(request, Request::Close) {
            if self.live.as_ref().is_some_and(|p| p.id == id) {
                self.shutdown();
            }
            return Ok("{}".into());
        }
        let live = self
            .live
            .as_mut()
            .filter(|p| p.id == id)
            .ok_or("This pass has ended.")?;
        if matches!(request, Request::Read) {
            let result = live.panel.read();
            if result.is_err() {
                self.shutdown();
            }
            return result;
        }
        live.panel.send(request)?;
        Ok("{}".into())
    }

    fn open(&mut self, id: u64, start: Start) -> Result<String, String> {
        if !matches!(start.requested, 256 | 512) {
            return Err("Choose 256 or 512 frames.".into());
        }
        let device = cpal::default_host()
            .default_output_device()
            .ok_or("Connect an audio output and press Play.")?;
        let output = device.default_output_config().map_err(|e| e.to_string())?;
        let channels = usize::from(output.channels());
        let rate = output.sample_rate();
        if output.sample_format() != cpal::SampleFormat::F32
            || channels == 0
            || !(44100..=96000).contains(&rate)
        {
            return Err("Choose a float32 audio output running at 44.1–96 kHz.".into());
        }
        let mut config = output.config();
        config.buffer_size = cpal::BufferSize::Fixed(start.requested);
        let (panel, mut render) = audio::prepare(&start, rate, channels)?;
        let errors = panel.signals.clone();
        let stream = device
            .build_output_stream(
                config,
                move |out: &mut [f32], info| {
                    let stamp = info.timestamp();
                    render.fill(out, stamp.playback.duration_since(stamp.callback));
                },
                move |error| match error.kind() {
                    cpal::ErrorKind::Xrun => {
                        errors.xruns.fetch_add(1, Relaxed);
                    }
                    cpal::ErrorKind::RealtimeDenied => errors.rt_denied.store(true, Relaxed),
                    _ => errors.failed.store(true, Relaxed),
                },
                None,
            )
            .map_err(|e| format!("Could not start audio with {} frames. {e}", start.requested))?;
        stream.play().map_err(|e| e.to_string())?;
        self.live = Some(Live {
            id,
            _stream: stream,
            panel,
        });
        Ok(json!({"rate":rate}).to_string())
    }

    pub(super) fn shutdown(&mut self) {
        if let Some(mut live) = self.live.take() {
            live.panel.signals.stop.store(true, Release);
            let until = Instant::now() + Duration::from_millis(120);
            while Instant::now() < until && !live.panel.signals.failed.load(Relaxed) {
                live.panel.receive();
                if live.panel.finished() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(2));
            }
        }
    }

    pub(super) fn active(&self) -> bool {
        self.live.is_some()
    }
}

struct Panel {
    mode: Mode,
    commands: Producer<Command>,
    acknowledgements: Consumer<Ack>,
    outstanding: usize,
    snapshots: Consumer<Packet>,
    completed: Consumer<Completion>,
    signals: Arc<Signals>,
    last: Packet,
    progress: Instant,
    done: Option<Completion>,
}

impl Panel {
    fn send(&mut self, request: Request) -> Result<(), String> {
        if matches!(request, Request::Stop) {
            self.signals.stop.store(true, Release);
            return Ok(());
        }
        if self.done.is_some() || self.signals.stop.load(Relaxed) {
            return Ok(());
        }
        let mut words = [0; 128];
        let command = match request {
            Request::Set { index, value } if index < 5 => return self.turn(index, value),
            Request::Mix { index, value } if index < 11 && self.mode != Mode::Punch => {
                return self.turn(index + 5, value);
            }
            Request::Cue { mode, pattern } if mode <= 6 => Command::Cue { mode, pattern },
            // Match the worklet if a late input arrives just as a take starts.
            _ if matches!(self.mode, Mode::Replay | Mode::Punch) => return Ok(()),
            Request::Answer { slot, packet }
                if !packet.is_empty() && packet.len() <= 128 && packet.len().is_multiple_of(16) =>
            {
                words[..packet.len()].copy_from_slice(&packet);
                Command::Answer {
                    slot,
                    words,
                    len: packet.len() / 16,
                }
            }
            Request::MidiMode { mode, figures }
                if mode <= 8 && figures.len() <= 4 && (mode >= 5 || figures.is_empty()) =>
            {
                let len = figures.len();
                for (i, f) in figures.iter().enumerate() {
                    if !(1..=256).contains(&f.bar) {
                        return Err("Invalid motif source.".into());
                    }
                    words[i * 16..i * 16 + 16].copy_from_slice(&f.packet);
                    words[len * 16 + i] = f.bar;
                }
                Command::MidiMode { mode, words, len }
            }
            Request::Midi {
                status,
                pitch,
                velocity,
                age_ms,
            } if (128..=159).contains(&status)
                && pitch <= 127
                && velocity <= 127
                && age_ms >= 0. =>
            {
                Command::Midi {
                    status,
                    pitch,
                    velocity,
                    age_ms,
                    received: Instant::now(),
                }
            }
            _ => return Err("Invalid control or performance packet.".into()),
        };
        // Reserve one reply per accepted request, even if the window stops polling.
        let ack = command.needs_ack();
        if ack && self.outstanding == QUEUE {
            return Err("Waiting for pending cues.".into());
        }
        // Only the all-off marker can use the final slot. If no slot remains,
        // an earlier marker is already queued and no later MIDI was accepted.
        let available = self.commands.slots();
        if available <= 1 && matches!(command, Command::Midi { .. }) {
            self.signals.midi_rejected.fetch_add(1, Relaxed);
            if available == 1 {
                let _ = self.commands.push(Command::Overflow);
            }
            return Ok(());
        }
        if available <= 1 || self.commands.push(command).is_err() {
            return Err("Performance queue full.".into());
        }
        self.outstanding += usize::from(ack);
        Ok(())
    }

    fn turn(&self, index: usize, value: Option<f64>) -> Result<(), String> {
        if value.is_some_and(|v| v < 0. || !v.is_finite()) {
            return Err("Invalid dial value.".into());
        }
        self.signals.targets[index].store(value.unwrap_or(-1.).to_bits(), Relaxed);
        let bit = 1 << index;
        if self.signals.dirty.fetch_or(bit, Release) & bit != 0 {
            self.signals.merged.fetch_add(1, Relaxed);
        }
        Ok(())
    }

    fn receive(&mut self) {
        self.last[15] = 0.;
        if self.done.is_some() {
            return;
        }
        let completed = self.completed.pop().ok();
        for _ in 0..self.snapshots.slots() {
            if let Ok(mut next) = self.snapshots.pop() {
                next[15] = next[15].max(self.last[15]);
                self.last = next;
                self.progress = Instant::now();
            }
        }
        if let Some(done) = completed {
            let peak = self.last[15];
            self.last = done.packet;
            self.last[11] = 0.;
            self.last[15] = self.last[15].max(peak);
            self.done = Some(done);
        }
    }

    fn finished(&self) -> bool {
        self.done
            .as_ref()
            .is_some_and(|d| Instant::now() >= d.ready)
    }

    fn read(&mut self) -> Result<String, String> {
        self.receive();
        if self.signals.failed.load(Relaxed) {
            return Err("Audio output interrupted. Check the device and start a new pass.".into());
        }
        if self.done.is_none() && self.progress.elapsed() > Duration::from_secs(3) {
            return Err("Audio output stalled. Check the device and start a new pass.".into());
        }
        let mut acks = Vec::new();
        while let Ok(ack) = self.acknowledgements.pop() {
            self.outstanding -= 1;
            acks.push(ack);
        }
        let xruns = self.signals.xruns.load(Relaxed);
        let mut result = json!({"acks":acks,"misses":xruns});
        if self.finished()
            && let Some(done) = &mut self.done
        {
            let t = &done.timing;
            self.last[11] = 1.;
            result["timing"] = json!(t);
            result["timing"]["reported_xruns"] = json!(xruns);
            result["timing"]["midi_rejected"] = json!(self.signals.midi_rejected.load(Relaxed));
            result["timing"]["rt_denied"] = json!(self.signals.rt_denied.load(Relaxed));
            let capture = self.mode == Mode::Record
                || (self.mode == Mode::Punch && self.last[16] > 0. && self.last[17] != 0.);
            if let Some(mut run) = done.run.take()
                && capture
                && self.last[14] == 0.
            {
                match run.take().and_then(|take| take.json()) {
                    Ok(raw) => result["take"] = json!(raw),
                    Err(_) => self.last[14] = 1.,
                }
            }
        }
        result["packet"] = json!(&self.last[..]);
        Ok(result.to_string())
    }
}
