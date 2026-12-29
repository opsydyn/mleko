#![cfg(feature = "studio")]
use acid_pal::{
    score::{Score, Wave},
    studio::{self, EVOLUTION, Panel, Renderer, Take},
};
use serde_json::{Value, json};

fn render((mut output, mut panel): (Renderer, Panel), period: usize) -> Vec<f32> {
    let mut samples = vec![-1.; panel.frames as usize];
    for block in samples.chunks_mut(period) {
        output.fill(block);
    }
    let final_state = panel.read();
    assert!(final_state.finished);
    assert_eq!(final_state.frame, panel.frames);
    samples
}

fn perform(rate: u32) -> (Take, Vec<f32>) {
    let score = Score::parse(EVOLUTION).unwrap();
    let mut held = [Some(347.628245201594), None, None, None, Some(0.98)];
    let (mut output, mut panel) = studio::record(&score, Wave::Square, rate, 1, held).unwrap();
    let mut samples = Vec::new();
    for size in [255, 257, 8000, 713, 43000, 417, 9] {
        match size {
            257 => held[1] = Some(0.9725470928150877),
            8000 => held[3] = Some(382.229341234578),
            713 => held[0] = None,
            43000 => held = [Some(860.), None, Some(0.47), Some(125.), None],
            417 => held = [None; 5],
            9 => held[4] = Some(0.96),
            _ => {}
        }
        panel.set(held).unwrap();
        let mut block = vec![0.; size];
        output.fill(&mut block);
        samples.extend_from_slice(&block);
    }
    assert!(panel.take().is_none());
    panel.stop();
    let mut fade = vec![0.; (rate / 200) as usize];
    for block in fade.chunks_mut(127) {
        output.fill(block);
    }
    samples.extend(fade);
    let take = panel.take().unwrap().unwrap();
    assert!(panel.take().is_none());
    assert_eq!(panel.read().moves, take.move_count());
    (take, samples)
}

#[test]
fn round_trip_is_bit_identical_across_callback_sizes_and_early_stop() {
    for rate in [44100, 48000, 96000] {
        let (original, samples) = perform(rate);
        let text = original.json().unwrap();
        let take = Take::parse(&text).unwrap();
        assert_eq!(take.json().unwrap(), text);
        assert!(matches!(take.wave(), Wave::Square));
        assert_eq!(
            take.score().json().unwrap(),
            Score::parse(EVOLUTION).unwrap().json().unwrap()
        );
        for period in [256, 512, 701] {
            let replay = render(take.replay(rate, 1).unwrap(), period);
            assert_eq!(samples.len(), replay.len());
            assert!(
                samples
                    .iter()
                    .zip(replay)
                    .all(|(a, b)| a.to_bits() == b.to_bits())
            );
        }
        let other_rate = 44100;
        let converted = take.replay(other_rate, 1).unwrap();
        let stop = samples.len() as u64 - u64::from(rate / 200);
        let expected = (stop * u64::from(other_rate) + u64::from(rate) / 2) / u64::from(rate)
            + u64::from(other_rate / 200);
        assert_eq!(converted.1.frames, expected);
        assert!(render(converted, 511).iter().all(|s| s.is_finite()));
    }
}

#[test]
fn override_hands_back_to_the_recorded_lane_and_does_not_change_the_take() {
    let (take, original) = perform(48000);
    let (mut output, mut panel) = take.replay(48000, 1).unwrap();
    let (mut reference, mut check) = take.replay(48000, 1).unwrap();
    panel.set([None, None, None, Some(950.), None]).unwrap();
    output.fill(&mut [0.; 1000]);
    assert!((panel.read().values[3] - 950.).abs() < 1e-8);
    panel.set([None; 5]).unwrap();
    output.fill(&mut [0.; 240]);
    reference.fill(&mut [0.; 1240]);
    let expected = check.read().values;
    assert!((expected[3] - 382.229341234578).abs() < 1e-8);
    assert_eq!(panel.read().values, expected);
    panel.stop();
    output.fill(&mut [0.; 256]);
    assert_eq!(panel.read().frame, 1480);
    assert_eq!(render(take.replay(48000, 1).unwrap(), 256), original);
}

#[test]
fn malformed_takes_and_ambiguous_movement_are_rejected() {
    let (take, _) = perform(48000);
    let base: Value = serde_json::from_str(&take.json().unwrap()).unwrap();
    for (field, val) in [
        ("/format", json!("acid-pal/studio-take/2")),
        ("/score/bpm", json!(0)),
        ("/wave", json!("sine")),
        ("/rate", json!(0)),
        ("/stop_frame", json!(2_880_001)),
        ("/moves/0/index", json!(5)),
        ("/moves/0/value", json!(0)),
        ("/moves/1/index", json!(0)),
        ("/moves/1/frame", json!(256)),
        ("/moves/2/frame", base["stop_frame"].clone()),
    ] {
        let mut doc = base.clone();
        *doc.pointer_mut(field).unwrap() = val;
        assert!(Take::parse(&doc.to_string()).is_err(), "accepted {field}");
    }
    assert!(Take::parse(&" ".repeat(studio::MAX_TAKE_BYTES + 1)).is_err());
}

#[test]
fn full_capture_survives_a_stalled_panel_and_an_event_on_a_downbeat() {
    let score = Score::parse(include_str!("../compositions/ap-001/line.json")).unwrap();
    let (mut output, mut panel) = studio::record(&score, Wave::Saw, 48000, 1, [None; 5]).unwrap();
    let mut sound = vec![0.; panel.frames as usize];
    let bar = (48000 * 240 + usize::from(score.bpm()) / 2) / usize::from(score.bpm());
    for block in sound[..bar].chunks_mut(128) {
        output.fill(block);
    }
    panel
        .set([Some(220.), Some(0.97), None, None, None])
        .unwrap();
    for block in sound[bar..].chunks_mut(256) {
        output.fill(block);
    }
    let record = panel.take().unwrap().unwrap();
    assert!(panel.read().finished);
    assert_eq!(record.move_count(), 2);
    assert_eq!(sound, render(record.replay(48000, 1).unwrap(), 543));
}

#[test]
fn overflowing_capture_keeps_audio_and_stop_live_and_never_yields_a_partial_take() {
    let score = Score::parse(EVOLUTION).unwrap();
    let (mut output, mut panel) = studio::record(&score, Wave::Saw, 48000, 1, [None; 5]).unwrap();
    for n in 0..14_000 {
        let target = if n % 2 == 0 {
            [Some(200.), Some(0.72), Some(0.5), Some(300.), Some(0.9)]
        } else {
            [None; 5]
        };
        panel.set(target).unwrap();
        output.fill(&mut [0.]);
    }
    panel.stop();
    output.fill(&mut [0.; 256]);
    let final_state = panel.read();
    assert!(final_state.finished && final_state.overflow && final_state.peak > 0.);
    assert_eq!(final_state.moves, 65_536);
    assert!(panel.take().unwrap().is_err());
}

#[test]
fn cli_wav_matches_every_captured_sample_and_protects_existing_files() {
    use std::{fs, process::Command};
    let (take, sound) = perform(44100);
    let dir = std::env::temp_dir().join(format!("acid-pal-studio-export-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let input = dir.join("session.take.json");
    let output = dir.join("session.wav");
    fs::write(&input, take.json().unwrap()).unwrap();
    let export = || {
        Command::new(env!("CARGO_BIN_EXE_acid-pal-studio"))
            .arg("--render-take")
            .arg(&input)
            .arg(&output)
            .output()
            .unwrap()
    };
    assert!(export().status.success());
    let mut wav = hound::WavReader::open(&output).unwrap();
    assert_eq!(wav.spec().sample_rate, 44100);
    assert_eq!(wav.spec().bits_per_sample, 24);
    assert_eq!(wav.spec().channels, 1);
    assert_eq!(wav.duration() as u64, take.frames());
    assert!(
        wav.samples::<i32>()
            .map(Result::unwrap)
            .eq(sound.iter().map(|x| (x * 8_388_607.).round() as i32))
    );
    drop(wav);
    fs::write(&output, "keep").unwrap();
    assert!(!export().status.success());
    assert_eq!(fs::read(&output).unwrap(), b"keep");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn take_interchange_requires_explicit_stop_and_release_fields() {
    let (take, _) = perform(48000);
    let mut doc: Value = serde_json::from_str(&take.json().unwrap()).unwrap();
    let stop = doc.as_object_mut().unwrap().remove("stop_frame").unwrap();
    assert!(Take::parse(&doc.to_string()).is_err());
    doc["stop_frame"] = stop;
    doc["moves"][0].as_object_mut().unwrap().remove("value");
    assert!(Take::parse(&doc.to_string()).is_err());
}
