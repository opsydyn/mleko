#![cfg(feature = "jack")]
//! The same receiver reads audio and MIDI in one graph cycle. No physical routes.
use acid_pal::{
    Transport,
    clock::Plan,
    midi::{self, Route},
    score::Score,
};
use std::{
    process::Command,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering::Relaxed},
    },
    time::{Duration, Instant},
};

struct Receiver {
    input: jack::Port<jack::AudioIn>,
    midi: jack::Port<jack::MidiIn>,
    audio: Vec<f32>,
    count: usize,
    packets: Vec<(u32, [u8; 3], usize, Instant)>,
    overflow: bool,
    note: Arc<AtomicBool>,
}

impl jack::ProcessHandler for Receiver {
    fn process(&mut self, _: &jack::Client, scope: &jack::ProcessScope) -> jack::Control {
        for event in self.midi.iter(scope) {
            if self.packets.len() == self.packets.capacity() || event.bytes.len() > 3 {
                self.overflow = true;
                continue;
            }
            let mut data = [0u8; 3];
            data[..event.bytes.len()].copy_from_slice(event.bytes);
            let frame = scope.last_frame_time().wrapping_add(event.time);
            self.packets
                .push((frame, data, event.bytes.len(), Instant::now()));
            if data[0] & 0xf0 == 0x90 {
                self.note.store(true, Relaxed);
            }
        }
        let input = self.input.as_slice(scope);
        if !self.packets.is_empty() {
            let next = self.count + input.len();
            if next <= self.audio.len() {
                self.audio[self.count..next].copy_from_slice(input);
                self.count = next;
            } else {
                self.overflow = true;
            }
        } else if input.iter().any(|s| *s != 0.) {
            self.overflow = true; // All tested modes send Start before the downbeat.
        }
        jack::Control::Continue
    }
}

#[derive(PartialEq)]
enum Case {
    Full,
    ClockOnly,
    Unplug,
}

fn capture(case: Case) {
    let file = if case == Case::Full {
        "compositions/ap-001/pressure-evolution.json"
    } else {
        "compositions/ap-001/line.json"
    };
    let score = Score::parse(&std::fs::read_to_string(file).unwrap()).unwrap();
    let (client, _) =
        jack::Client::new("acid-pal-capture", jack::ClientOptions::NO_START_SERVER).unwrap();
    let rate = client.sample_rate();
    let period = client.buffer_size();
    if let Ok(n) = std::env::var("ACID_TEST_PERIOD") {
        assert_eq!(period, n.parse::<u32>().unwrap());
        assert_eq!(rate, 48000);
    }
    let plan = Plan::new(&score, 1, rate).unwrap().with_evolution_voice();
    let n = plan.frames() as usize;
    let pulse = (f64::from(rate) * 60. / (24. * f64::from(plan.bpm()))).round() as u32;
    let expected = if case == Case::ClockOnly {
        midi::clock_only(&plan)
    } else {
        Route::new("s-1", None, None, true)
            .unwrap()
            .sequence(&plan, true)
    };
    let input = client
        .register_port("audio", jack::AudioIn::default())
        .unwrap();
    let midi = client
        .register_port("midi", jack::MidiIn::default())
        .unwrap();
    let audio_name = input.name().unwrap();
    let midi_name = midi.name().unwrap();
    let note = Arc::new(AtomicBool::new(false));
    let r = Receiver {
        input,
        midi,
        audio: vec![f32::NAN; n + rate as usize * 3],
        count: 0,
        packets: Vec::with_capacity(expected.len()),
        overflow: false,
        note: note.clone(),
    };
    let active = client.activate_async((), r).unwrap();
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_acid-pal"));
    cmd.args([
        "perform",
        file,
        "--audio-port",
        &audio_name,
        "--port",
        &midi_name,
        "--buffer-frames",
        &period.to_string(),
    ]);
    let advance = if case == Case::ClockOnly {
        cmd.args(["--clock-only", "--midi-offset-frames", "-173"]);
        173
    } else {
        cmd.args(["--profile", "s-1", "--clock", "--controls"]);
        0
    };
    let mut child = cmd.spawn().unwrap();
    if case == Case::Unplug {
        let deadline = Instant::now() + Duration::from_secs(3);
        while !note.load(Relaxed) && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(1));
        }
        assert!(note.load(Relaxed));
        active
            .as_client()
            .disconnect_ports_by_name("acid-pal:audio", &audio_name)
            .unwrap();
    }
    let status = child.wait().unwrap();
    let (_, _, r) = active.deactivate().unwrap();
    assert!(!r.overflow);
    if case == Case::Unplug {
        assert!(!status.success());
        assert_eq!(r.packets.last().unwrap().1, [0xfc, 0, 0]);
        assert!(r.packets.iter().any(|p| p.1 == [0x82, 38, 0]));
        assert!(r.packets.len() < expected.len());
        return;
    }
    assert!(status.success());
    assert_eq!(r.packets.len(), expected.len());
    let first = r.packets[0].0;
    let mut first_clock = None;
    let mut last_phase = 0.;
    let mut max_interval = 0_f64;
    for ((frame, data, len, time), packet) in r.packets.iter().zip(&expected) {
        assert_eq!(&data[..*len], packet.bytes());
        let target = if packet.bytes() == [0xfa] {
            0
        } else {
            pulse + packet.frame as u32
        };
        assert_eq!(frame.wrapping_sub(first), target);
        if packet.bytes() == [0xf8] {
            let phase = (time
                .duration_since(*first_clock.get_or_insert(*time))
                .as_secs_f64()
                - packet.at.as_secs_f64())
                * 1000.;
            max_interval = max_interval.max((phase - last_phase).abs());
            last_phase = phase;
        }
    }
    let mut reference = vec![0.; n];
    Transport::new(plan).fill(&mut reference, 1);
    let origin = pulse as usize + advance;
    assert!(r.count >= origin + n);
    assert!(
        r.audio[..origin]
            .iter()
            .chain(&r.audio[origin + n..r.count])
            .all(|&s| s == 0.)
    );
    let differing = r.audio[origin..origin + n]
        .iter()
        .zip(reference)
        .filter(|(a, b)| a.to_bits() != b.to_bits())
        .count();
    println!(
        "compared_frames={n} differing_frames={differing} midi_packets={} lead_frames={advance} receiver_clock_phase_ms={last_phase:.3} max_clock_interval_error_ms={max_interval:.3}",
        expected.len()
    );
    assert_eq!(differing, 0);
}

#[test]
#[ignore = "private JACK graph"]
fn full_pressure_and_s1_automation() {
    capture(Case::Full);
}

#[test]
#[ignore = "private JACK graph"]
fn clock_only_with_receiver_compensation() {
    capture(Case::ClockOnly);
}

#[test]
#[ignore = "private JACK graph"]
fn audio_disconnect_releases_hardware() {
    capture(Case::Unplug);
}
