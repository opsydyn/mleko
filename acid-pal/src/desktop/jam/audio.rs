//! One bounded FIFO for musical events, a latest target for each knob, and
//! independent paths for stop and completion. Only copyable messages cross
//! during a pass. The final transfer returns Chain ownership to the UI.
use super::*;

#[derive(Default)]
pub(super) struct Signals {
    pub targets: [AtomicU64; 16],
    pub dirty: AtomicU32,
    pub merged: AtomicU64,
    pub stop: AtomicBool,
    pub failed: AtomicBool,
    pub xruns: AtomicU64,
    pub rt_denied: AtomicBool,
    pub midi_rejected: AtomicU64,
}

#[derive(Clone, Copy)]
pub(super) enum Command {
    Overflow,
    Cue {
        mode: u8,
        pattern: usize,
    },
    Answer {
        slot: u8,
        words: [u16; 128],
        len: usize,
    },
    MidiMode {
        mode: u8,
        words: [u16; 128],
        len: usize,
    },
    Midi {
        status: u8,
        pitch: u8,
        velocity: u8,
        age_ms: f64,
        received: Instant,
    },
}

#[derive(Clone, Copy, Serialize)]
pub(super) struct Ack {
    pending: f64,
    ok: bool,
    bar: usize,
    answer: bool,
}

impl Command {
    pub fn needs_ack(&self) -> bool {
        match self {
            Self::Cue { mode, .. } => *mode != 4,
            Self::Answer { .. } => true,
            _ => false,
        }
    }

    fn apply(
        self,
        run: &mut Chain,
        rate: u32,
        latency: Duration,
        started: Instant,
        last_midi_frame: &mut u64,
    ) -> bool {
        match self {
            Self::Overflow => {
                run.midi_overflow();
                true
            }
            Self::Cue { mode, pattern } => bridge::cue(run, mode, pattern),
            Self::Answer { slot, words, len } => bridge::answer(run, slot, &words, len),
            Self::MidiMode { mode, words, len } => {
                *last_midi_frame = 0;
                run.midi_mode(mode).is_ok()
                    && (len == 0 || bridge::remember(run, &words, len, usize::from(words[16])))
            }
            Self::Midi {
                status,
                pitch,
                velocity,
                age_ms,
                received,
            } => {
                // Estimate the input's place on the audible timeline. Direct
                // monitoring itself always starts at the next writable sample.
                let age = age_ms / 1000.
                    + started.saturating_duration_since(received).as_secs_f64()
                    + latency.as_secs_f64();
                let frame = run
                    .position()
                    .saturating_sub((age * f64::from(rate)).round() as u64);
                // The estimated output latency may change between callbacks.
                // Preserve the event order just as the Web Audio host does.
                *last_midi_frame = frame.max(*last_midi_frame);
                run.midi_event(*last_midi_frame, status, pitch, velocity)
                    .is_ok()
            }
        }
    }
}

#[derive(Default, Clone, Copy, Serialize)]
pub(super) struct Timing {
    rate: u32,
    requested_frames: u32,
    blocks: u64,
    min_block_frames: usize,
    max_block_frames: usize,
    max_fill_us: u64,
    max_gap_us: u64,
    over_budget: u64,
    gaps_over_2x: u64,
}

pub(super) struct Completion {
    pub run: Option<Box<Chain>>,
    pub packet: Packet,
    pub timing: Timing,
    pub ready: Instant,
}

pub(super) struct Audio {
    run: Option<Box<Chain>>,
    held: Holds,
    channels: usize,
    scratch: [f32; 1024],
    commands: Consumer<Command>,
    acknowledgements: Producer<Ack>,
    snapshots: Producer<Packet>,
    completed: Producer<Completion>,
    signals: Arc<Signals>,
    timing: Timing,
    previous: Option<(Instant, Duration)>,
    last_midi_frame: u64,
    stopping: bool,
}

pub(super) fn prepare(start: &Start, rate: u32, channels: usize) -> Result<(Panel, Audio), String> {
    let mut run = Box::new(start.build(rate)?);
    let mut last = [0.; 90];
    bridge::snapshot(&mut run, &mut last);
    last[60] = -1.;
    let signals = Arc::new(Signals::default());
    let (send, commands) = RingBuffer::new(QUEUE + 1);
    let (acknowledgements, acks) = RingBuffer::new(QUEUE);
    let (snapshots, packets) = RingBuffer::new(32);
    let (completed, results) = RingBuffer::new(1);
    let panel = Panel {
        mode: start.mode,
        commands: send,
        acknowledgements: acks,
        outstanding: 0,
        snapshots: packets,
        completed: results,
        signals: signals.clone(),
        last,
        progress: Instant::now(),
        done: None,
    };
    let audio = Audio {
        run: Some(run),
        held: start.held,
        channels,
        scratch: [0.; 1024],
        commands,
        acknowledgements,
        snapshots,
        completed,
        signals,
        timing: Timing {
            rate,
            requested_frames: start.requested,
            ..Timing::default()
        },
        previous: None,
        last_midi_frame: 0,
        stopping: false,
    };
    Ok((panel, audio))
}

impl Audio {
    pub fn fill(&mut self, out: &mut [f32], latency: Duration) {
        let Some(run) = self.run.as_deref_mut() else {
            out.fill(0.);
            return;
        };
        if out.is_empty() || !out.len().is_multiple_of(self.channels) {
            out.fill(0.);
            return;
        }
        let started = Instant::now();
        let frames = out.len() / self.channels;
        let t = &mut self.timing;
        let budget = Duration::from_nanos(frames as u64 * 1_000_000_000 / u64::from(t.rate));
        if let Some((then, period)) = self.previous.replace((started, budget)) {
            let gap = started.duration_since(then);
            t.max_gap_us = t.max_gap_us.max(gap.as_micros() as u64);
            t.gaps_over_2x += u64::from(gap > period * 2);
        }
        t.min_block_frames = if t.blocks == 0 {
            frames
        } else {
            t.min_block_frames.min(frames)
        };
        t.max_block_frames = t.max_block_frames.max(frames);
        t.blocks += 1;

        let signals = &self.signals;
        let dirty = signals.dirty.swap(0, Acquire);
        if dirty != 0 {
            let targets = std::array::from_fn(|i| f64::from_bits(signals.targets[i].load(Relaxed)));
            bridge::controls(run, &mut self.held, &targets, dirty);
        }
        // Apply messages in order, bounded to those present on entry.
        for _ in 0..self.commands.slots() {
            let Ok(command) = self.commands.pop() else {
                break;
            };
            let ok = command.apply(run, t.rate, latency, started, &mut self.last_midi_frame);
            if command.needs_ack() {
                let ack = Ack {
                    pending: bridge::stat(run, 9),
                    ok,
                    bar: run.bar(),
                    answer: matches!(command, Command::Answer { .. }),
                };
                if self.acknowledgements.push(ack).is_err() {
                    signals.failed.store(true, Relaxed);
                }
            } else if !ok {
                signals.midi_rejected.fetch_add(1, Relaxed);
            }
        }
        if !self.stopping && signals.stop.load(Acquire) {
            self.stopping = true;
            run.stop();
        }

        for block in out.chunks_mut(self.scratch.len() * self.channels) {
            let mono = &mut self.scratch[..block.len() / self.channels];
            run.fill(mono);
            for (frame, &sample) in block.chunks_exact_mut(self.channels).zip(mono.iter()) {
                let (main, other) = frame.split_at_mut(self.channels.min(2));
                main.fill(sample);
                other.fill(0.);
            }
        }
        // Skip intermediate reports if display polling stalls. The peak then
        // accumulates in Chain until space returns. Completion has its own slot.
        let done = run.finished();
        let mut packet = [0.; 90];
        if done || self.snapshots.slots() != 0 {
            bridge::snapshot(run, &mut packet);
            packet[58..64].copy_from_slice(&[
                frames as f64,
                t.blocks as f64,
                -1.,
                t.min_block_frames as f64,
                t.max_block_frames as f64,
                signals.merged.load(Relaxed) as f64,
            ]);
            if !done {
                let _ = self.snapshots.push(packet);
            }
        }
        let elapsed = started.elapsed();
        t.max_fill_us = t.max_fill_us.max(elapsed.as_micros() as u64);
        t.over_budget += u64::from(elapsed > budget);
        if done {
            // No further renderer calls. Delay close until the last buffer
            // has reached the speakers. Never destroy Chain on this thread.
            let ready = started + latency.min(Duration::from_secs(2)) + budget;
            let result = Completion {
                run: self.run.take(),
                packet,
                timing: *t,
                ready,
            };
            if let Err(rtrb::PushError::Full(result)) = self.completed.push(result) {
                self.run = result.run;
                signals.failed.store(true, Relaxed);
            }
        }
    }
}
