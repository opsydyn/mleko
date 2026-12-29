use acid_pal::{
    clock::{Action, Plan},
    midi::{PPQN, Route, sequence},
    score::Score,
};
use serde_json::{Value, json};
use std::{fs, process::Command};

const LINE: &str = include_str!("../compositions/ap-001/line.json");
const EVOLUTION: &str = include_str!("../compositions/ap-001/pressure-evolution.json");

fn plan(input: &str, loops: usize, rate: u32) -> Plan {
    Plan::new(&Score::parse(input).unwrap(), loops, rate).unwrap()
}

#[test]
fn routes_are_explicit_and_reject_unmapped_edits() {
    let p = plan(LINE, 2, 48000);
    for (id, channel) in [("t-8", 2), ("s-1", 3)] {
        let route = Route::new(id, None, None, false).unwrap();
        assert_eq!(route.channel(), channel);
        assert_eq!(
            route.sequence(&p, true),
            sequence(&p, channel, true).unwrap()
        );
        assert_eq!(Route::new(id, Some(16), None, false).unwrap().channel(), 16);
        assert!(Route::new(id, None, Some("kick"), false).is_err());
    }
    for (id, ch, hit, controls) in [
        ("generic", None, None, false),
        ("t-8", Some(0), None, false),
        ("s-1", Some(17), None, true),
        ("generic", Some(1), None, true),
        ("unknown", Some(2), None, false),
        ("t-8", None, None, true),
        ("tr-6s", None, None, false),
        ("t-8-rhythm", None, Some("bass"), false),
        ("tr-6s", None, Some("kick"), true),
    ] {
        assert!(Route::new(id, ch, hit, controls).is_err(), "{id}");
    }
}

#[test]
fn s1_changes_only_four_controls_without_moving_notes_or_clock() {
    let s1 = Route::new("s-1", None, None, true).unwrap();
    let p = plan(EVOLUTION, 1, 48000);
    let timed = s1.sequence(&p, true);
    assert!(timed.windows(2).all(|a| a[0].tick <= a[1].tick));
    let baseline = sequence(&p, 3, true).unwrap();
    assert_eq!(
        timed
            .iter()
            .copied()
            .filter(|x| x.bytes()[0] != 0xb2)
            .collect::<Vec<_>>(),
        baseline
    );
    let mut last = [None; 128];
    let mut counts = [0; 128];
    for packet in timed {
        if let [0xb2, cc, value] = *packet.bytes() {
            assert!([74, 71, 24, 75].contains(&cc));
            assert!(value < 128);
            assert_eq!(packet.tick % 200, 0);
            assert_ne!(last[cc as usize].replace(value), Some(value));
            counts[cc as usize] += 1;
        }
    }
    assert_eq!(counts[75], 1);
    for cc in [74, 71, 24] {
        assert!(counts[cc] > 36);
    }
    let mut d: Value = serde_json::from_str(LINE).unwrap();
    d["patch"]["decay_ms"] = json!(1500);
    d["patch"]["env_mod"] = json!(0.);
    d["patch"]["resonance"] = json!(1.);
    d["patterns"][0]["cutoff_hz"] = json!(40);
    d["patterns"][1]["cutoff_hz"] = json!(6000);
    let p = plan(&d.to_string(), 1, 44100);
    let packets = s1.sequence(&p, false);
    let controls = packets
        .iter()
        .filter(|m| m.bytes()[0] == 0xb2)
        .map(|m| (m.tick, m.bytes()))
        .collect::<Vec<_>>();
    assert_eq!(controls[0], (0, &[0xb2, 74, 0][..]));
    assert_eq!(controls[1], (0, &[0xb2, 71, 127][..]));
    assert_eq!(controls[2], (0, &[0xb2, 24, 0][..]));
    assert_eq!(controls[3], (0, &[0xb2, 75, 127][..]));
    assert!(controls.contains(&(9600, &[0xb2, 74, 64][..])));
    assert!(controls.contains(&(19200, &[0xb2, 74, 127][..])));
}

#[test]
fn rhythm_is_one_named_hit_per_fresh_attack_including_at_loop_seams() {
    let p = plan(EVOLUTION, 2, 96000);
    let attacks = p
        .events()
        .iter()
        .filter_map(|e| match e.action {
            Action::Note {
                legato: false,
                accent,
                ..
            } => Some((e.tick, e.frame, if accent { 120 } else { 78 })),
            _ => None,
        })
        .collect::<Vec<_>>();
    for (name, t8, tr) in [
        ("kick", 36, 36),
        ("snare", 38, 38),
        ("clap", 50, 39),
        ("tom", 47, 43),
        ("closed-hat", 42, 42),
        ("open-hat", 46, 46),
    ] {
        for (device, key) in [("t-8-rhythm", t8), ("tr-6s", tr)] {
            let messages = Route::new(device, None, Some(name), false)
                .unwrap()
                .sequence(&p, false);
            assert_eq!(messages.len(), 2 * attacks.len());
            for (pair, &(tick, frame, velocity)) in messages.as_chunks::<2>().0.iter().zip(&attacks)
            {
                assert_eq!(pair[0].bytes(), [0x99, key, velocity]);
                assert_eq!(pair[0].tick, tick);
                assert_eq!(pair[0].frame, frame);
                assert_eq!(pair[1].bytes(), [0x89, key, 0]);
                assert_eq!(pair[1].tick, tick + 300);
                assert!(pair[1].frame < p.frames());
            }
        }
    }
}

// Independent reader for the subset emitted by the studio and CLI.
fn check_smf(route: Route, p: &Plan, bars: u64) {
    let bytes = route.smf(p);
    assert!(read_smf(route, p, bars, &bytes).is_empty());
}

fn read_smf(route: Route, p: &Plan, bars: u64, bytes: &[u8]) -> Vec<(u64, String)> {
    let mut markers = Vec::new();
    assert_eq!(&bytes[..12], b"MThd\0\0\0\x06\0\0\0\x01");
    assert_eq!(&bytes[12..14], &4800u16.to_be_bytes());
    assert_eq!(&bytes[14..18], b"MTrk");
    assert_eq!(
        u32::from_be_bytes(bytes[18..22].try_into().unwrap()) as usize,
        bytes.len() - 22
    );
    assert_eq!(&bytes[22..26], &[0, 255, 81, 3]);
    let tempo = u32::from_be_bytes([0, bytes[26], bytes[27], bytes[28]]);
    assert!((f64::from(tempo) - 60_000_000. / f64::from(p.bpm())).abs() <= 0.5);
    assert_eq!(&bytes[29..37], &[0, 255, 88, 4, 4, 2, 24, 8]);
    let mut data = bytes[37..].iter().copied();
    let mut tick = 0;
    let mut messages = route.sequence(p, false).into_iter();
    loop {
        let mut delta = 0u64;
        let mut count = 0;
        loop {
            let b = data.next().unwrap();
            count += 1;
            assert!(count <= 4);
            delta = (delta << 7) + u64::from(b & 127);
            if b < 128 {
                break;
            }
        }
        tick += delta;
        let message = [
            data.next().unwrap(),
            data.next().unwrap(),
            data.next().unwrap(),
        ];
        if message == [255, 47, 0] {
            break;
        }
        if message[..2] == [255, 6] {
            let text = data.by_ref().take(message[2] as usize).collect();
            markers.push((tick, String::from_utf8(text).unwrap()));
            continue;
        }
        let expected = messages.next().unwrap();
        assert_eq!(expected.tick, tick);
        assert_eq!(expected.bytes(), message);
        assert!([0x80, 0x90, 0xb0].contains(&(message[0] & 0xf0)));
    }
    assert_eq!(tick, bars * 4 * u64::from(PPQN));
    assert!(messages.next().is_none() && data.next().is_none());
    markers
}

#[test]
fn section_markers_follow_repeats_and_silent_bars_without_moving_notes() {
    let route = Route::new("generic", Some(1), None, false).unwrap();
    for silent in [false, true] {
        let mut doc: Value = serde_json::from_str(LINE).unwrap();
        if silent {
            for pattern in doc["patterns"].as_array_mut().unwrap() {
                pattern["steps"] = json!(vec!["rest"; 16]);
            }
        }
        let base = Score::parse(&doc.to_string()).unwrap();
        let plan = Plan::new(&base, 2, 44100).unwrap();
        assert_eq!(route.score_smf(&base, 2).unwrap(), route.smf(&plan));
        let tagged = base
            .label(base.revision(), 1, 1, Some("Intro"))
            .unwrap()
            .label(base.revision() + 1, 2, 2, Some("Écho"))
            .unwrap();
        let bytes = route.score_smf(&tagged, 2).unwrap();
        assert_eq!(
            read_smf(route, &plan, 4, &bytes),
            [
                (0, "Intro".into()),
                (19200, "Écho".into()),
                (38400, "Intro".into()),
                (57600, "Écho".into())
            ]
        );
    }
}

#[test]
fn exported_ticks_keep_tempo_slides_swing_and_silent_tail_at_every_rate() {
    let generic = Route::new("generic", Some(1), None, false).unwrap();
    for route in [
        generic,
        Route::new("s-1", None, None, true).unwrap(),
        Route::new("tr-6s", None, Some("tom"), false).unwrap(),
    ] {
        let a = plan(EVOLUTION, 1, 44100);
        let b = plan(EVOLUTION, 1, 96000);
        assert_eq!(route.smf(&a), route.smf(&b));
        check_smf(route, &b, 36);
        check_smf(route, &plan(LINE, 2, 48000), 4);
    }
    let mut silent: Value = serde_json::from_str(LINE).unwrap();
    for pattern in silent["patterns"].as_array_mut().unwrap() {
        pattern["steps"] = json!(vec!["rest"; 16]);
    }
    check_smf(generic, &plan(&silent.to_string(), 128, 44100), 256);
}

#[test]
fn cli_rejects_unsafe_routes_before_writing_and_preserves_existing_files() {
    let score = "compositions/ap-001/line.json";
    let dest = std::env::temp_dir().join(format!("acid-pal-midi-{}.mid", std::process::id()));
    let run = |args: &[&str]| {
        Command::new(env!("CARGO_BIN_EXE_acid-pal"))
            .arg("midi")
            .args(args)
            .output()
            .unwrap()
    };
    let export = |args: &[&str]| {
        Command::new(env!("CARGO_BIN_EXE_acid-pal"))
            .args(["midi", "export", score])
            .arg(&dest)
            .args(args)
            .output()
            .unwrap()
    };
    assert!(!export(&["--profile", "t-8", "--controls"]).status.success());
    assert!(!export(&["--profile", "s-1", "--clock"]).status.success());
    assert!(!dest.exists());
    assert!(
        export(&["--profile", "t-8", "--loops", "2"])
            .status
            .success()
    );
    assert!(!export(&["--profile", "s-1"]).status.success());
    assert_eq!(
        fs::read(&dest).unwrap(),
        Route::new("t-8", None, None, false)
            .unwrap()
            .smf(&plan(LINE, 2, 48000))
    );
    fs::remove_file(dest).unwrap();
    let report = run(&[
        "plan",
        score,
        "--profile",
        "s-1",
        "--clock",
        "--events",
        "--controls",
    ]);
    assert!(report.status.success());
    let meta: Value = serde_json::from_slice(&report.stdout).unwrap();
    assert_eq!(meta["clocks"], 192);
    assert_eq!(meta["events"][2]["bytes"], json!([146, 38, 120]));
    assert_eq!(meta["events"][3]["bytes"], json!([178, 74, 27]));
    assert_eq!(meta["note_ons"], meta["note_offs"]);
    assert!(
        !run(&["plan", score, "--port", "irrelevant"])
            .status
            .success()
    );
}
