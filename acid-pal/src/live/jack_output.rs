//! Shared JACK frame clock. The native MIDI writer preserves offsets inside
//! the period. Connect the entire graph before advancing either output.
use super::{
    Delivery, Plan, Result, Score, midi,
    perform::{Meter, Perform},
    stop_flag,
};
use acid_pal::{
    performance::{Failure, Feed, Performance},
    playback::Renderer,
};
use jack::{Client, ClientOptions, Control, ProcessScope, RawMidi};
use std::{
    sync::{
        Arc,
        atomic::{
            AtomicBool, AtomicU64,
            Ordering::{Acquire, Relaxed, Release},
        },
    },
    thread,
    time::{Duration, Instant},
};

#[derive(Default)]
struct State {
    armed: AtomicBool,
    done: AtomicBool,
    check_routes: AtomicBool,
    rate_changed: AtomicBool,
    xruns: AtomicU64,
    cycles: AtomicU64,
}

struct Watch(Arc<State>, u32);
impl jack::NotificationHandler for Watch {
    fn sample_rate(&mut self, _: &Client, rate: u32) -> Control {
        if rate != self.1 {
            self.0.rate_changed.store(true, Relaxed);
        }
        Control::Continue
    }
    fn xrun(&mut self, _: &Client) -> Control {
        if self.0.armed.load(Relaxed) && !self.0.done.load(Relaxed) {
            self.0.xruns.fetch_add(1, Relaxed);
        }
        Control::Continue
    }
    fn ports_connected(&mut self, _: &Client, _: jack::PortId, _: jack::PortId, connected: bool) {
        if !connected {
            self.0.check_routes.store(true, Release);
        }
    }
    fn port_rename(&mut self, _: &Client, _: jack::PortId, _: &str, _: &str) -> Control {
        self.0.check_routes.store(true, Release);
        Control::Continue
    }
}

#[derive(Default)]
struct Continuity(Option<u32>);
impl Continuity {
    fn advance(&mut self, start: u32, size: u32) -> bool {
        self.0
            .replace(start.wrapping_add(size))
            .is_none_or(|expected| expected == start)
    }
}

struct Process {
    midi: jack::Port<jack::MidiOut>,
    audio: Option<jack::Port<jack::AudioOut>>,
    stop: Arc<AtomicBool>,
    state: Arc<State>,
    run: Performance,
    delivery: Delivery,
    continuity: Continuity,
    gap: bool,
    strict_clock: bool,
    clock_lost: bool,
    failure: Option<Failure>,
    released: bool,
    draining: bool,
    meter: Meter,
}

impl jack::ProcessHandler for Process {
    fn process(&mut self, _: &Client, scope: &ProcessScope) -> Control {
        let mut writer = self.midi.writer(scope);
        let out = self
            .audio
            .as_mut()
            .map_or(&mut [][..], |port| port.as_mut_slice(scope));
        if !self.state.armed.load(Acquire) || self.draining {
            out.fill(0.);
            if self.draining {
                self.state.done.store(true, Release);
            }
            return Control::Continue;
        }
        let now = Instant::now();
        let n = scope.n_frames();
        self.gap |= !self.continuity.advance(scope.last_frame_time(), n);
        // Never replay a backlog after dropped or repeated JACK periods.
        let timing = self.run.timing();
        if self.strict_clock {
            self.clock_lost |= self.state.xruns.load(Relaxed) > 0
                || self.meter.missed_pulse(now, timing.rate, timing.pulse);
        }
        let cancel = self.gap
            || self.clock_lost
            || self.failure.is_some()
            || self.stop.load(Relaxed)
            || self.state.rate_changed.load(Relaxed);
        if cancel && !self.released {
            self.delivery.cleanup(|bytes| {
                if writer.write(&RawMidi { time: 0, bytes }).is_err() {
                    self.failure = Some(Failure::Write);
                }
            });
            self.released = true;
        }
        let result = self.run.period(n, out, 1, cancel, |time, p| {
            let bytes = p.bytes();
            if writer.write(&RawMidi { time, bytes }).is_err() {
                return false;
            }
            self.delivery.sent(bytes);
            true
        });
        if let Err(e) = result {
            // Write cleanup at the start of the next cycle, after the last
            // successful offset in this one.
            self.failure = Some(e);
        } else {
            self.draining = self.run.finished();
        }
        self.meter.record(now, n, self.run.timing().rate);
        self.state.cycles.store(self.meter.periods, Relaxed);
        Control::Continue
    }
}

pub fn send(score: Score, loops: usize, name: &str, route: midi::Route, clock: bool) -> Result<()> {
    let (client, _) = Client::new("acid-pal", ClientOptions::NO_START_SERVER)?;
    let plan = Plan::new(&score, loops, client.sample_rate())?;
    let run = Performance::midi_only(&plan, route, clock);
    drive(client, run, None, name, None, route.channel(), stop_flag()?)
}

pub(super) fn perform(cmd: &Perform, score: &Score, feed: Feed) -> Result<()> {
    let (client, _) = Client::new("acid-pal", ClientOptions::NO_START_SERVER)?;
    let period = client.buffer_size();
    if cmd.buffer_frames.is_some_and(|n| n != period) {
        return Err("requested period differs from JACK server".into());
    }
    let stop = stop_flag()?;
    let plan = cmd.plan(score, client.sample_rate())?;
    let (renderer, run) = Performance::prepare(plan, feed, cmd.midi_offset_frames, period, || {
        stop.load(Relaxed)
    })
    .ok_or("cancelled during preparation")?;
    drive(
        client,
        run,
        renderer,
        &cmd.port,
        Some(cmd),
        feed.channel().unwrap_or(1),
        stop,
    )
}

fn drive(
    client: Client,
    run: Performance,
    mut renderer: Option<Renderer>,
    name: &str,
    performance: Option<&Perform>,
    channel: u8,
    stop: Arc<AtomicBool>,
) -> Result<()> {
    let midi = client.register_port("out", jack::MidiOut::default())?;
    let mut routes = vec![(midi.name()?, midi.clone_unowned(), name)];
    let audio = if let Some(cmd) = performance {
        let out = client.register_port("audio", jack::AudioOut::default())?;
        routes.push((out.name()?, out.clone_unowned(), cmd.audio_port.as_str()));
        Some(out)
    } else {
        None
    };
    let state = Arc::new(State::default());
    let watch = Watch(state.clone(), run.timing().rate);
    let process = Process {
        midi,
        audio,
        stop: stop.clone(),
        state: state.clone(),
        run,
        delivery: Delivery::new(channel),
        continuity: Continuity::default(),
        gap: false,
        strict_clock: performance.is_some_and(|p| p.strict_clock),
        clock_lost: false,
        failure: None,
        released: false,
        draining: false,
        meter: Meter::default(),
    };
    let active = client.activate_async(watch, process)?;
    for (source, _, dest) in &routes {
        active.as_client().connect_ports_by_name(source, dest)?;
    }
    state.check_routes.store(true, Release);
    state.armed.store(true, Release);
    let mut disconnected = false;
    let mut last_cycle = 0;
    let mut progress = Instant::now();
    while !state.done.load(Acquire) {
        if state.check_routes.swap(false, Acquire)
            && routes
                .iter()
                .any(|(_, port, dest)| !port.is_connected_to(dest).unwrap_or(false))
        {
            disconnected = true;
            stop.store(true, Relaxed);
        }
        let cycle = state.cycles.load(Relaxed);
        if cycle != last_cycle {
            last_cycle = cycle;
            progress = Instant::now();
        } else if progress.elapsed() > Duration::from_secs(2) {
            return Err("JACK process stalled, silence the receiver locally".into());
        }
        if let Some(source) = renderer.as_mut() {
            if !stop.load(Relaxed) {
                source.refill();
            }
            thread::sleep(Duration::from_millis(2));
        } else {
            thread::sleep(Duration::from_millis(5));
        }
    }
    let (_, _, process) = active.deactivate()?;
    process.meter.report(
        process.run.timing(),
        process.run.dispatched(),
        state.xruns.load(Relaxed),
    );
    if disconnected {
        return Err("JACK destination disconnected, check routing and restart explicitly".into());
    }
    if state.rate_changed.load(Relaxed) {
        return Err("JACK sample rate changed, restart explicitly".into());
    }
    if process.clock_lost {
        return Err("lost real-time clock, stopped both outputs".into());
    }
    if process.gap {
        return Err("JACK frame discontinuity, stopped both outputs".into());
    }
    if let Some(e) = process.failure {
        return Err(e.into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strict_clock_compares_against_period_plus_pulse() {
        let mut m = Meter::default();
        let start = Instant::now();
        let pulse = Duration::from_millis(20);
        assert!(!m.missed_pulse(start, 48000, pulse));
        m.record(start, 480, 48000);
        assert!(!m.missed_pulse(start + Duration::from_micros(29999), 48000, pulse));
        assert!(m.missed_pulse(start + Duration::from_millis(30), 48000, pulse));
    }

    #[test]
    fn distinguish_wrap_and_period_resize_from_missing_or_repeated_frames() {
        let mut c = Continuity::default();
        assert!(c.advance(u32::MAX - 255, 256));
        assert!(c.advance(0, 512));
        assert!(c.advance(512, 128));
        assert!(!c.advance(768, 128));
        assert!(!c.advance(768, 128));
    }
}
