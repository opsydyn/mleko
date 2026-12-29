//! Bounded render-ahead for a finite performance. Only Output touches the device.
use crate::{Transport, clock::Plan};
use rtrb::{Consumer, Producer, RingBuffer};

pub struct Renderer {
    player: Transport,
    tx: Producer<f32>,
    total: usize,
}

pub struct Output {
    rx: Consumer<f32>,
    remaining: usize,
    fade: usize,
    stopping: bool,
}

/// Keep at least one eighth of a second in reserve. This affects pre-roll work, not
/// driver latency. Publish the first samples before starting the device.
pub fn prepare(plan: Plan) -> (Renderer, Output) {
    let reserve = (plan.rate() as usize / 8).next_power_of_two();
    let (mut renderer, output) = allocate(plan, reserve);
    renderer.refill();
    (renderer, output)
}

/// At small requested periods keep a finite performance entirely in memory
/// when it fits. The device then needs neither a producer nor a refill timer.
/// The bound is on mono PCM, independent of the device channel count.
pub const MAX_RESIDENT_FRAMES: usize = 32 * 1024 * 1024 / size_of::<f32>();

pub fn prepare_device(
    plan: Plan,
    period: Option<u32>,
    stream: bool,
    mut cancelled: impl FnMut() -> bool,
) -> Option<(Option<Renderer>, Output)> {
    let total = plan.frames() as usize;
    if stream || !matches!(period, Some(1..=512)) || total > MAX_RESIDENT_FRAMES {
        let (renderer, output) = prepare(plan);
        return Some((Some(renderer), output));
    }
    let (mut renderer, output) = allocate(plan, total);
    while !renderer.player.finished() {
        if cancelled() {
            return None;
        }
        renderer.publish(4096);
    }
    Some((None, output))
}

fn allocate(plan: Plan, reserve: usize) -> (Renderer, Output) {
    let rate = plan.rate() as usize;
    let total = plan.frames() as usize;
    let (tx, rx) = RingBuffer::new(reserve);
    let renderer = Renderer {
        player: Transport::new(plan),
        tx,
        total,
    };
    (
        renderer,
        Output {
            rx,
            remaining: total,
            fade: rate / 200,
            stopping: false,
        },
    )
}

impl Renderer {
    /// Called from the control thread. Commit in small batches so the
    /// first ready samples don't have to wait behind a full refill.
    pub fn refill(&mut self) {
        self.publish(usize::MAX);
    }

    fn publish(&mut self, limit: usize) {
        let mut free = self
            .tx
            .slots()
            .min(limit)
            .min(self.total - self.player.position() as usize);
        while free > 0 {
            let n = free.min(256);
            let mut chunk = self.tx.write_chunk(n).expect("reserved writer slots");
            let (a, b) = chunk.as_mut_slices();
            self.player.fill(a, 1);
            self.player.fill(b, 1);
            chunk.commit_all();
            free -= n;
        }
    }
}

#[derive(Debug)]
pub struct Starved;

impl Output {
    pub(crate) fn silence(&mut self) {
        self.remaining = 0;
    }

    pub fn finished(&self) -> bool {
        self.remaining == 0
    }

    /// No blocking, retries or rendering in the callback. Cancel at the read
    /// head so the queue never adds to stop latency. Never replay stale PCM.
    pub fn fill(
        &mut self,
        samples: &mut [f32],
        channels: usize,
        cancel: bool,
    ) -> Result<(), Starved> {
        if channels == 0 {
            samples.fill(0.);
            return Ok(());
        }
        if cancel && self.remaining > self.fade {
            self.stopping = true;
            self.remaining = self.fade;
        }
        let n = (samples.len() / channels).min(self.remaining);
        let Ok(chunk) = self.rx.read_chunk(n) else {
            samples.fill(0.);
            self.remaining = 0;
            return Err(Starved);
        };
        let (a, b) = chunk.as_slices();
        let (out, tail) = samples.split_at_mut(n * channels);
        if self.stopping {
            for (i, (frame, &x)) in out
                .chunks_exact_mut(channels)
                .zip(a.iter().chain(b))
                .enumerate()
            {
                frame.fill(x * (self.remaining - i - 1) as f32 / self.fade as f32);
            }
        } else {
            // Keep the hot path contiguous even when the read wraps.
            let (first, second) = out.split_at_mut(a.len() * channels);
            copy_mono(a, first, channels);
            copy_mono(b, second, channels);
        }
        chunk.commit_all();
        tail.fill(0.);
        self.remaining -= n;
        Ok(())
    }
}

fn copy_mono(source: &[f32], dest: &mut [f32], channels: usize) {
    match channels {
        1 => dest.copy_from_slice(source),
        2 => {
            for (frame, &x) in dest.as_chunks_mut::<2>().0.iter_mut().zip(source) {
                *frame = [x, x];
            }
        }
        _ => {
            for (frame, &x) in dest.chunks_exact_mut(channels).zip(source) {
                frame.fill(x);
            }
        }
    }
}
