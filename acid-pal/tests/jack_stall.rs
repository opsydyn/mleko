#![cfg(all(feature = "jack", target_os = "linux"))]
//! Fault injection only. Run alone on a private synchronous JACK dummy
//! server. The deliberately missed deadline invalidates any timing run.
use jack::{Client, ClientOptions, Control, ProcessScope, contrib::ClosureProcessHandler};
use std::{
    process::{Command, Stdio},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering::Relaxed},
    },
    thread,
    time::{Duration, Instant},
};

#[test]
#[ignore = "intentionally suspends its own sender, requires a private synchronous dummy graph"]
fn release_after_stalled_sender() {
    let (client, _) = Client::new("acid-pal-clock-fault", ClientOptions::NO_START_SERVER).unwrap();
    let audio = client
        .register_port("audio", jack::AudioIn::default())
        .unwrap();
    let midi = client
        .register_port("midi", jack::MidiIn::default())
        .unwrap();
    let audio_dest = audio.name().unwrap();
    let midi_dest = midi.name().unwrap();
    let (on, off, stopped, late) = (
        Arc::new(AtomicBool::new(false)),
        Arc::new(AtomicBool::new(false)),
        Arc::new(AtomicBool::new(false)),
        Arc::new(AtomicBool::new(false)),
    );
    let (heard, released, halt, backlog) = (on.clone(), off.clone(), stopped.clone(), late.clone());
    let listen = move |_: &Client, scope: &ProcessScope| {
        let _ = audio.as_slice(scope);
        for packet in midi.iter(scope) {
            match packet.bytes {
                [0x91, 38, 120] if !heard.load(Relaxed) => heard.store(true, Relaxed),
                [0x81, 38, 0] => released.store(true, Relaxed),
                [0xfc] if released.load(Relaxed) => halt.store(true, Relaxed),
                [status, ..] if status & 0xf0 == 0x90 || halt.load(Relaxed) => {
                    backlog.store(true, Relaxed)
                }
                _ => {}
            }
        }
        Control::Continue
    };
    let receiver = client
        .activate_async((), ClosureProcessHandler::new(listen))
        .unwrap();
    let mut child = Command::new(env!("CARGO_BIN_EXE_acid-pal"))
        .args([
            "perform",
            "compositions/ap-001/line.json",
            "--profile",
            "t-8",
            "--clock",
            "--strict-clock",
            "--port",
            &midi_dest,
            "--audio-port",
            &audio_dest,
        ])
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let start = Instant::now();
    while !on.load(Relaxed)
        && start.elapsed() < Duration::from_secs(4)
        && child.try_wait().unwrap().is_none()
    {
        thread::sleep(Duration::from_millis(1));
    }
    if on.load(Relaxed) {
        // Suspend only this test's child. No test instrumentation or waits
        // inside an audio callback. Use a separate process to resume it.
        let signal = |name| {
            Command::new("kill")
                .arg(name)
                .arg(child.id().to_string())
                .status()
        };
        let pause = signal("-STOP");
        thread::sleep(Duration::from_millis(75));
        let resume = signal("-CONT");
        if !resume.is_ok_and(|s| s.success()) {
            let _ = child.kill();
            panic!("could not resume child");
        }
        assert!(pause.unwrap().success());
    }
    let result = child.wait_with_output().unwrap();
    receiver.deactivate().unwrap();
    let error = String::from_utf8_lossy(&result.stderr);
    assert!(on.load(Relaxed), "no first note before injection: {error}");
    assert!(
        !result.status.success() && error.contains("lost real-time clock"),
        "{error}"
    );
    assert!(off.load(Relaxed) && stopped.load(Relaxed) && !late.load(Relaxed));
}
