//! Synthesis runs on the control thread. The audio callback consumes ready PCM.
mod delivery;
mod perform;
pub(crate) use perform::Perform;
#[cfg(not(feature = "jack"))]
mod portable;
use crate::{Audition, Result};
use acid_pal::{clock::Plan, midi, playback, score::Score};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use delivery::Delivery;
use midir::MidiOutput;
use rtrb::RingBuffer;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering::Relaxed},
    },
    thread,
    time::{Duration, Instant},
};

fn stop_flag() -> Result<Arc<AtomicBool>> {
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    ctrlc::set_handler(move || flag.store(true, Relaxed))?;
    Ok(stop)
}

#[derive(Default)]
struct Stats {
    callbacks: u64,
    max_ns: u64,
    total_ns: u64,
    late: u64,
    starved: bool,
    max_gap_ns: u64,
    min_frames: u64,
    max_frames: u64,
    long_gaps: u64,
    last_budget_ns: u64,
}

#[derive(Default)]
struct Notifications {
    xruns: AtomicU64,
    rt_denied: AtomicBool,
    failed: AtomicBool,
}

pub fn play(
    score: Score,
    audition: Audition,
    buffer_frames: Option<u32>,
    stream: bool,
) -> Result<()> {
    #[cfg(feature = "jack")]
    let host = cpal::host_from_id(cpal::HostId::Jack)?;
    #[cfg(not(feature = "jack"))]
    let host = cpal::default_host();

    let device = host
        .default_output_device()
        .ok_or("no default audio output")?;
    let config = device.default_output_config()?;
    if config.sample_format() != cpal::SampleFormat::F32 {
        return Err("play requires a float32 output, use render for offline WAV".into());
    }
    let channels = config.channels() as usize;
    let rate = config.sample_rate();
    let plan = audition.plan(&score, rate)?;
    let mut stream_config = config.config();
    if let Some(size) = buffer_frames {
        stream_config.buffer_size = cpal::BufferSize::Fixed(size);
    }
    let frames = plan.frames();
    let stop = stop_flag()?;
    let started = Instant::now();
    let Some((mut renderer, mut output)) =
        playback::prepare_device(plan, buffer_frames, stream, || stop.load(Relaxed))
    else {
        return Err("cancelled while preparing playback".into());
    };
    let prepare_ms = started.elapsed().as_secs_f64() * 1000.;
    let resident = renderer.is_none();
    let mut last = None;
    let cancelled = stop.clone();
    // One writer. Keep measurements local and publish once after the last
    // sample, without a shared atomic read-modify-write on each period.
    let mut audio = Stats::default();
    let (mut finish, mut completed) = RingBuffer::new(1);
    let notifications = Arc::new(Notifications::default());
    let errors = notifications.clone();
    let stream = device.build_output_stream(
        stream_config,
        move |out: &mut [f32], info| {
            if output.finished() {
                out.fill(0.);
                return;
            }
            let before = Instant::now();
            if let Some(previous) = last.replace(before) {
                let gap = before.duration_since(previous).as_nanos() as u64;
                audio.max_gap_ns = audio.max_gap_ns.max(gap);
                if gap > 2 * audio.last_budget_ns {
                    audio.long_gaps += 1;
                }
            }
            if output.fill(out, channels, cancelled.load(Relaxed)).is_err() {
                audio.starved = true;
            }
            let cost = before.elapsed().as_nanos() as u64;
            let frames = (out.len() / channels) as u64;
            let budget = frames * 1_000_000_000 / u64::from(rate);
            audio.last_budget_ns = budget;
            if audio.callbacks == 0 || frames < audio.min_frames {
                audio.min_frames = frames;
            }
            audio.max_frames = audio.max_frames.max(frames);
            audio.callbacks += 1;
            audio.total_ns += cost;
            audio.max_ns = audio.max_ns.max(cost);
            if cost > budget {
                audio.late += 1;
            }
            if output.finished() {
                let t = info.timestamp();
                let latency = t.playback.duration_since(t.callback);
                let drain = latency + Duration::from_nanos(budget);
                // Only this transition from running to finished pushes.
                let _ = finish.push((std::mem::take(&mut audio), drain));
            }
        },
        move |err| match err.kind() {
            cpal::ErrorKind::Xrun => {
                errors.xruns.fetch_add(1, Relaxed);
            }
            cpal::ErrorKind::RealtimeDenied => errors.rt_denied.store(true, Relaxed),
            _ => errors.failed.store(true, Relaxed),
        },
        None,
    )?;
    stream.play()?;
    let timeout = Instant::now() + Duration::from_secs_f64(frames as f64 / rate as f64 + 5.);
    let mut interrupt_time = None;
    let mut refills = 0;
    let mut synthesis = Duration::ZERO;
    let mut longest = Duration::ZERO;
    let stats = loop {
        if notifications.failed.load(Relaxed) {
            return Err("audio output failed".into());
        }
        if let Ok((stats, drain)) = completed.pop() {
            thread::sleep(drain);
            break stats;
        }
        if stop.load(Relaxed)
            && interrupt_time.get_or_insert_with(Instant::now).elapsed()
                > Duration::from_millis(100)
        {
            return Err("audio output stalled during stop".into());
        }
        if Instant::now() > timeout {
            return Err("audio output stalled".into());
        }
        let Some(renderer) = renderer.as_mut() else {
            // Cancellation is read by the callback. This wait only observes
            // device completion and errors, and never clocks the audio.
            thread::sleep(Duration::from_millis(20));
            continue;
        };
        let started = Instant::now();
        renderer.refill();
        let elapsed = started.elapsed();
        refills += 1;
        synthesis += elapsed;
        longest = longest.max(elapsed);
        thread::sleep(Duration::from_millis(2));
    };
    drop(stream);
    println!(
        "rate={rate} channels={channels} max_frames={} callbacks={} fill_ms={:.3} max_us={:.3} over_budget={} reported_xruns={} max_gap_ms={:.3} starved={} interrupted={} min_frames={} gaps_over_2x={} rt_denied={} refills={refills} producer_ms={:.3} producer_max_ms={:.3} resident={resident} prepare_ms={prepare_ms:.3}",
        stats.max_frames,
        stats.callbacks,
        stats.total_ns as f64 / 1e6,
        stats.max_ns as f64 / 1e3,
        stats.late,
        notifications.xruns.load(Relaxed),
        stats.max_gap_ns as f64 / 1e6,
        stats.starved,
        stop.load(Relaxed),
        stats.min_frames,
        stats.long_gaps,
        notifications.rt_denied.load(Relaxed),
        synthesis.as_secs_f64() * 1000.,
        longest.as_secs_f64() * 1000.,
    );
    if stats.starved {
        return Err("audio queue depleted, stopped to avoid late playback".into());
    }
    Ok(())
}

pub fn ports() -> Result<()> {
    let output = MidiOutput::new("acid-pal")?;
    for port in output.ports() {
        println!("{}", output.port_name(&port)?);
    }
    Ok(())
}

#[cfg(feature = "jack")]
mod jack_output;
#[cfg(feature = "jack")]
pub use jack_output::send;

#[cfg(not(feature = "jack"))]
fn wait_until(due: Instant, stop: &AtomicBool) -> bool {
    while !stop.load(Relaxed) {
        let remaining = due.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return true;
        }
        // Yield the CPU during long gaps. Bound the spin to the last 150 us.
        if remaining > Duration::from_micros(150) {
            thread::sleep((remaining - Duration::from_micros(150)).min(Duration::from_millis(5)));
        } else {
            std::hint::spin_loop();
        }
    }
    false
}

#[cfg(not(feature = "jack"))]
pub fn send(score: Score, loops: usize, name: &str, route: midi::Route, clock: bool) -> Result<()> {
    let plan = Plan::new(&score, loops, 48000)?;
    let packets = route.sequence(&plan, clock);
    let stop = stop_flag()?;
    let mut conn = connect(name)?;
    let mut delivery = Delivery::new(route.channel());
    let mut late = Vec::with_capacity(packets.len());
    let start = Instant::now();
    let mut result = Ok(());
    for packet in &packets {
        let due = start + packet.at;
        if !wait_until(due, &stop) {
            break;
        }
        let delay = due.elapsed();
        // After a suspension, stop safely instead of dumping stale notes.
        if delay >= Duration::from_secs_f64(60. / (24. * f64::from(plan.bpm()))) {
            result = Err("missed a full MIDI clock period".into());
            break;
        }
        let data = packet.bytes();
        if let Err(e) = conn.send(data) {
            result = Err(e.into());
            break;
        }
        late.push(delay.as_nanos());
        delivery.sent(data);
    }
    delivery.cleanup(|bytes| {
        if let Err(e) = conn.send(bytes) {
            result = Err(e.into());
        }
    });

    late.sort_unstable();
    if !late.is_empty() {
        println!(
            "host_dispatches={} p50_us={:.3} p99_us={:.3} max_us={:.3} interrupted={}",
            late.len(),
            late[late.len() / 2] as f64 / 1e3,
            late[late.len() * 99 / 100] as f64 / 1e3,
            late[late.len() - 1] as f64 / 1e3,
            stop.load(Relaxed)
        );
    }
    result
}

#[cfg(not(feature = "jack"))]
fn connect(name: &str) -> Result<midir::MidiOutputConnection> {
    let output = MidiOutput::new("acid-pal")?;
    let mut ports = output
        .ports()
        .into_iter()
        .filter(|p| output.port_name(p).as_deref() == Ok(name));
    let port = ports.next().ok_or("MIDI output not found, check ports")?;
    if ports.next().is_some() {
        return Err("ambiguous MIDI output name".into());
    }
    output
        .connect(&port, "acid-pal-out")
        .map_err(|e| e.to_string().into())
}
