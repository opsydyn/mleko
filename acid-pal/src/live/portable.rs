//! Core Audio/ALSA: send MIDI on the control thread at the device's
//! predicted playback time. The callback only publishes fixed-size records.
use super::{
    Delivery, Notifications, Result, Score, connect,
    perform::{Meter, Perform},
    stop_flag, wait_until,
};
use acid_pal::{
    midi::Packet,
    performance::{Feed, Performance},
};
use cpal::{
    StreamInstant,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use rtrb::RingBuffer;
use std::{
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering::Relaxed},
    },
    thread,
    time::{Duration, Instant},
};

fn stamp(playback: StreamInstant, offset: u32, rate: u32) -> Option<StreamInstant> {
    let hz = u64::from(rate);
    playback.checked_add(Duration::from_nanos(
        (u64::from(offset) * 1_000_000_000 + hz / 2) / hz,
    ))
}

const STALL: Duration = Duration::from_secs(2);

fn deadline(due: StreamInstant, device: StreamInstant, host: Instant) -> Option<Instant> {
    if let Some(ahead) = due.checked_duration_since(device) {
        if ahead > STALL {
            return None;
        }
        host.checked_add(ahead)
    } else {
        host.checked_sub(device.duration_since(due))
    }
}

pub(super) fn perform(cmd: &Perform, score: &Score, feed: Feed) -> Result<()> {
    let device = cpal::default_host()
        .default_output_device()
        .ok_or("no default audio output")?;
    let config = device.default_output_config()?;
    if config.sample_format() != cpal::SampleFormat::F32 {
        return Err("perform requires a float32 output".into());
    }
    let channels = usize::from(config.channels());
    let rate = config.sample_rate();
    let size = cmd.buffer_frames.unwrap_or(512);
    let mut config = config.config();
    config.buffer_size = cpal::BufferSize::Fixed(size);
    let stop = stop_flag()?;
    let plan = cmd.plan(score, rate)?;
    let (mut renderer, mut run) =
        Performance::prepare(plan, feed, cmd.midi_offset_frames, size, || {
            stop.load(Relaxed)
        })
        .ok_or("cancelled during preparation")?;
    let timing = run.timing();
    let mut port = connect(&cmd.port)?;
    let mut delivery = Delivery::new(feed.channel().unwrap_or(1));
    let mut delays = Vec::with_capacity(timing.packets);
    let (mut tx, mut rx) = RingBuffer::<(StreamInstant, Packet)>::new(256);
    let (mut finish, mut completed) = RingBuffer::new(1);
    let cycle = Arc::new(AtomicU64::new(0));
    let heartbeat = cycle.clone();
    let notifications = Arc::new(Notifications::default());
    let errors = notifications.clone();
    let cancel = stop.clone();
    let abort = stop.clone();
    let mut meter = Meter::default();
    let mut fault = None;
    let stream = device.build_output_stream(
        config,
        move |out: &mut [f32], info| {
            if run.finished() {
                out.fill(0.);
                return;
            }
            let before = Instant::now();
            let playback = info.timestamp().playback;
            let n = (out.len() / channels) as u32;
            if let Err(e) = run.period(n, out, channels, cancel.load(Relaxed), |offset, p| {
                stamp(playback, offset, rate).is_some_and(|at| tx.push((at, p)).is_ok())
            }) {
                fault = Some(e);
                cancel.store(true, Relaxed);
            }
            meter.record(before, n, rate);
            heartbeat.store(meter.periods, Relaxed);
            if run.finished() {
                let _ = finish.push((
                    std::mem::take(&mut meter),
                    stamp(playback, n, rate),
                    fault.take(),
                ));
            }
        },
        move |err| {
            match err.kind() {
                cpal::ErrorKind::RealtimeDenied => {
                    errors.rt_denied.store(true, Relaxed);
                    return;
                }
                cpal::ErrorKind::Xrun => {
                    errors.xruns.fetch_add(1, Relaxed);
                }
                _ => errors.failed.store(true, Relaxed),
            }
            // Previously queued hardware timestamps are now untrustworthy.
            abort.store(true, Relaxed);
        },
        None,
    )?;
    stream.play()?;

    // Long scores may need ongoing synthesis. It cannot block MIDI dispatch.
    let mut end = None;
    let mut status: Result<()> = Ok(());
    let mut interrupted = false;
    thread::scope(|scope| {
        if let Some(mut source) = renderer.take() {
            let stop = &stop;
            scope.spawn(move || {
                while !stop.load(Relaxed) {
                    source.refill();
                    thread::sleep(Duration::from_millis(2));
                }
            });
        }
        let mut last = 0;
        let mut changed = Instant::now();
        loop {
            if stop.load(Relaxed) {
                break;
            }
            let next = cycle.load(Relaxed);
            if next != last {
                last = next;
                changed = Instant::now();
            }
            if changed.elapsed() > STALL {
                status = Err("audio callbacks stalled".into());
                break;
            }
            if end.is_none() {
                end = completed.pop().ok();
            }
            let Ok((stamp, packet)) = rx.pop() else {
                if end.is_some() {
                    break;
                }
                thread::sleep(Duration::from_micros(250));
                continue;
            };
            // Re-anchor each packet to the device clock. A late packet can
            // never shift the deadlines of any later packets.
            let Some(due) = deadline(stamp, stream.now(), Instant::now()) else {
                status = Err("invalid audio device timestamp".into());
                break;
            };
            if !wait_until(due, &stop) {
                break;
            }
            let late = due.elapsed();
            if late >= timing.pulse {
                status = Err("missed a full MIDI clock period, stopped both outputs".into());
                break;
            }
            if let Err(e) = port.send(packet.bytes()) {
                status = Err(e.into());
                break;
            }
            delays.push(late);
            delivery.sent(packet.bytes());
        }
        interrupted = stop.load(Relaxed);
        stop.store(true, Relaxed);
        delivery.cleanup(|bytes| {
            if let Err(e) = port.send(bytes) {
                status = Err(e.into());
            }
        });
    });

    // Wait for the last PCM block (or cancellation fade) to reach the device.
    let start = Instant::now();
    while end.is_none() && !notifications.failed.load(Relaxed) && start.elapsed() < STALL {
        end = completed.pop().ok();
        if end.is_none() {
            thread::sleep(Duration::from_millis(1));
        }
    }
    if let Some((meter, drain, fault)) = end {
        if let Some(at) = drain {
            let remaining = at.duration_since(stream.now());
            if remaining <= STALL {
                thread::sleep(remaining);
            } else {
                status = Err("audio drain stalled".into());
            }
        }
        meter.report(timing, delays.len(), notifications.xruns.load(Relaxed));
        let interrupted = interrupted
            && fault.is_none()
            && notifications.xruns.load(Relaxed) == 0
            && !notifications.failed.load(Relaxed);
        println!(
            "interrupted={interrupted} starved={}",
            matches!(fault, Some(acid_pal::performance::Failure::Starved))
        );
        if let Some(e) = fault {
            return Err(e.into());
        }
    } else if status.is_ok() {
        status = Err("audio output stopped before drain".into());
    }
    drop(stream);
    delays.sort_unstable();
    if !delays.is_empty() {
        println!(
            "host_dispatches={} p99_us={:.3} max_us={:.3} rt_denied={}",
            delays.len(),
            delays[delays.len() * 99 / 100].as_secs_f64() * 1e6,
            delays.last().unwrap().as_secs_f64() * 1e6,
            notifications.rt_denied.load(Relaxed)
        );
    }
    if notifications.xruns.load(Relaxed) > 0 {
        return Err("audio xrun invalidated queued MIDI, restart explicitly".into());
    }
    if notifications.failed.load(Relaxed) {
        return Err("audio output failed".into());
    }
    status
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn playback_anchors_follow_the_device_and_preserve_lateness() {
        let now = Instant::now();
        let device = StreamInstant::from_nanos(9_999_999_000);
        let playback = device + Duration::from_millis(8);
        let cue = stamp(playback, 173, 48000).unwrap();
        assert_eq!(
            deadline(cue, device, now).unwrap(),
            now + Duration::from_nanos(11_604_167)
        );
        assert_eq!(
            deadline(cue, cue + Duration::from_millis(22), now),
            Some(now - Duration::from_millis(22))
        );
        assert_eq!(deadline(cue + Duration::from_secs(3), device, now), None);
    }
}
