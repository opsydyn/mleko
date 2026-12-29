#![cfg(feature = "jack")]
//! End-to-end check with a real, local JACK input. No physical ports touched.
use acid_pal::{clock::Plan, midi::Route, score::Score};
use std::{
    process::Command,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering::Relaxed},
    },
    time::{Duration, Instant},
};

struct Capture {
    port: jack::Port<jack::MidiIn>,
    packets: Vec<(Instant, u32, [u8; 3], usize)>,
    overflow: bool,
    heard: Arc<AtomicBool>,
}

impl jack::ProcessHandler for Capture {
    fn process(&mut self, _: &jack::Client, scope: &jack::ProcessScope) -> jack::Control {
        for event in self.port.iter(scope) {
            let time = Instant::now();
            if self.packets.len() == self.packets.capacity() || event.bytes.len() > 3 {
                self.overflow = true;
                continue;
            }
            let mut data = [0; 3];
            data[..event.bytes.len()].copy_from_slice(event.bytes);
            if data[0] & 0xf0 == 0x90 {
                self.heard.store(true, Relaxed);
            }
            self.packets.push((
                time,
                scope.last_frame_time().wrapping_add(event.time),
                data,
                event.bytes.len(),
            ));
        }
        jack::Control::Continue
    }
}

#[test]
#[ignore = "requires a running JACK server"]
fn receive_performance() {
    capture(End::Finish, "generic", None, false);
}

#[test]
#[ignore = "requires a running JACK server"]
fn interrupt_releases_the_held_note() {
    capture(End::Interrupt, "generic", None, false);
}

#[test]
#[ignore = "requires a running JACK server"]
fn receive_s1_automation() {
    capture(End::Finish, "s-1", None, true);
}

#[test]
#[ignore = "requires a running JACK server"]
fn receive_drum_hits() {
    capture(End::Finish, "tr-6s", Some("clap"), false);
}

#[test]
#[ignore = "requires a running JACK server"]
fn lost_destination_stops_the_sender() {
    capture(End::Disconnect, "t-8", None, false);
}

#[derive(PartialEq)]
enum End {
    Finish,
    Interrupt,
    Disconnect,
}

fn capture(end: End, profile: &str, hit: Option<&str>, controls: bool) {
    // Exercise every bar of Pressure Evolution, including the busy final sweeps.
    let (line, loops, clocks) = if controls {
        ("compositions/ap-001/pressure-evolution.json", 1, 3456)
    } else {
        ("compositions/ap-001/line.json", 2, 384)
    };
    let score = Score::parse(&std::fs::read_to_string(line).unwrap()).unwrap();
    let (client, _) =
        jack::Client::new("acid-pal-measure", jack::ClientOptions::NO_START_SERVER).unwrap();
    let plan = Plan::new(&score, loops, client.sample_rate()).unwrap();
    if let Ok(size) = std::env::var("ACID_TEST_PERIOD") {
        assert_eq!(client.buffer_size(), size.parse::<u32>().unwrap());
        assert_eq!(plan.rate(), 48000);
    }
    let channel = (profile == "generic").then_some(2);
    let route = Route::new(profile, channel, hit, controls).unwrap();
    let sent = route.sequence(&plan, true);
    let port = client
        .register_port("midi_in", jack::MidiIn::default())
        .unwrap();
    let name = port.name().unwrap();
    let heard = Arc::new(AtomicBool::new(false));
    let capture = Capture {
        heard: heard.clone(),
        port,
        packets: Vec::with_capacity(sent.len()),
        overflow: false,
    };
    let receiver = client.activate_async((), capture).unwrap();
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_acid-pal"));
    cmd.args(["send", line, "--port", &name, "--clock", "--loops"])
        .arg(loops.to_string());
    if channel.is_some() {
        cmd.args(["--channel", "2"]);
    } else {
        cmd.args(["--profile", profile]);
    }
    if controls {
        cmd.arg("--controls");
    }
    if let Some(hit) = hit {
        cmd.args(["--hit", hit]);
    }
    let mut child = cmd.spawn().unwrap();
    if end != End::Finish {
        let deadline = Instant::now() + Duration::from_secs(2);
        while !heard.load(Relaxed) && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(1));
        }
        assert!(heard.load(Relaxed));
        if end == End::Disconnect {
            receiver.deactivate().unwrap();
            let started = Instant::now();
            assert!(!child.wait().unwrap().success());
            assert!(started.elapsed() < Duration::from_secs(2));
            return;
        }
        assert!(
            Command::new("kill")
                .arg("-INT")
                .arg(child.id().to_string())
                .status()
                .unwrap()
                .success()
        );
    }
    let status = child.wait().unwrap();
    let (_, _, capture) = receiver.deactivate().unwrap();
    assert!(status.success());
    assert!(!capture.overflow);
    if end == End::Interrupt {
        let data: Vec<_> = capture
            .packets
            .iter()
            .filter(|p| p.2[0] != 0xf8)
            .map(|p| p.2)
            .collect();
        assert_eq!(
            data,
            [[0xfa, 0, 0], [0x91, 38, 120], [0x81, 38, 0], [0xfc, 0, 0]]
        );
        return;
    }
    assert_eq!(sent.len(), capture.packets.len());
    let mut offsets = Vec::new();
    let mut first = None;
    let start = capture.packets[0].1;
    for ((time, frame, bytes, n), expected) in capture.packets.iter().zip(sent) {
        assert_eq!(u64::from(frame.wrapping_sub(start)), expected.frame);
        assert_eq!(&bytes[..*n], expected.bytes());
        if bytes[0] == 0xf8 {
            let elapsed = time.duration_since(*first.get_or_insert(*time));
            offsets.push((elapsed.as_secs_f64() - expected.at.as_secs_f64()) * 1000.);
        }
    }
    assert_eq!(offsets.len(), clocks);
    let drift = *offsets.last().unwrap();
    let mut intervals: Vec<_> = offsets.windows(2).map(|v| (v[1] - v[0]).abs()).collect();
    intervals.sort_by(f64::total_cmp);
    println!(
        "profile={profile} received={} clocks={} callback_final_phase_ms={drift:.3} abs_interval_p50_ms={:.3} p99_ms={:.3} max_ms={:.3}",
        capture.packets.len(),
        offsets.len(),
        intervals[intervals.len() / 2],
        intervals[intervals.len() * 99 / 100],
        intervals[intervals.len() - 1]
    );
}
