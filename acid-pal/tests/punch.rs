#![cfg(feature = "arrangement")]
use acid_pal::studio::{EVOLUTION, Take, chain::Chain};
use serde_json::{Value, json};

fn source(rate: u32, bpm: u64) -> Value {
    let mut score: Value = serde_json::from_str(EVOLUTION).unwrap();
    score["performance"].as_array_mut().unwrap().truncate(4);
    score["bpm"] = bpm.into();
    let frame = |n: u64| (n * u64::from(rate) * 240 + bpm / 2) / bpm;
    json!({
        "format": "acid-pal/studio-take/1", "score":score, "rate":rate,
        "wave":"square", "stop_frame":null, "moves":[
            {"frame":0,"index":0,"value":152.4},
            {"frame":frame(1),"index":0,"value":249.8},
            {"frame":frame(1),"index":1,"value":0.0},
            {"frame":frame(1)+2,"index":3,"value":777.6},
            {"frame":frame(2),"index":0,"value":900.0},
            {"frame":frame(2),"index":1,"value":null},
            {"frame":frame(3),"index":4,"value":0.9},
        ]
    })
}

fn parse(v: &Value) -> Take {
    Take::parse(&v.to_string()).unwrap()
}
fn document(t: &Take) -> Value {
    serde_json::from_str(&t.json().unwrap()).unwrap()
}

#[test]
fn downbeat_capture_keeps_order_and_scope_and_respects_release() {
    let raw = source(44100, 143);
    let take = parse(&raw);
    let edited = take.to_score(0, 2, 3).unwrap();
    let score: Value = serde_json::from_str(&edited.json().unwrap()).unwrap();
    assert_eq!(edited.revision(), 1);
    assert_eq!(edited.order(), take.score().order());
    assert_eq!(score["patch"]["wave"], "square");
    let bars = &score["performance"];
    let original = &raw["score"]["performance"];
    assert_eq!(bars[0], original[0]);
    assert_eq!(bars[3], original[3]);
    assert_eq!(bars[1]["cutoff_hz"], 250);
    assert_eq!(bars[1]["resonance"], 0.);
    assert_eq!(bars[1]["decay_ms"], original[1]["decay_ms"]);
    assert_eq!(bars[2]["cutoff_hz"], 900);
    assert_eq!(bars[2]["resonance"], original[2]["resonance"]);
    assert_eq!(bars[2]["decay_ms"], 778);
    assert!(take.to_score(1, 2, 3).is_err());
    assert_eq!(document(&take)["moves"], raw["moves"]);
}

#[test]
fn staged_punch_is_sample_exact_including_handoff_and_replay_at_other_blocks() {
    for (rate, bpm) in [(48000, 144), (44100, 143)] {
        let raw = source(rate, bpm);
        let source = parse(&raw);
        let mut run = Chain::punch(&source, 2, 3, 0).unwrap();
        let mut heard = vec![0.; run.frames() as usize];
        let end = raw["moves"][6]["frame"].as_u64().unwrap() as usize;
        let start = raw["moves"][1]["frame"].as_u64().unwrap() as usize;
        assert!(run.punch_move(1, Some(0.5)).is_err());
        assert!(run.punch_move(0, Some(3.)).is_err());
        assert!(run.set([None; 5]).is_err());
        run.punch_move(0, Some(580.)).unwrap();
        run.punch_move(0, Some(600.)).unwrap();
        for (i, b) in heard.chunks_mut(509).enumerate() {
            if i == 200 {
                run.punch_move(0, None).unwrap();
            }
            if i == 280 {
                run.punch_move(0, Some(1220.)).unwrap();
            }
            run.fill(b);
        }
        assert_eq!(run.punch_status(), Some((3, true)));
        assert!(run.punch_move(0, Some(312.)).is_err());
        let candidate = run.take().unwrap();
        let result = document(&candidate);
        let lane = |v: &Value, n: u64| {
            v["moves"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|m| m["index"] == n)
                .cloned()
                .collect::<Vec<_>>()
        };
        for n in 1..5 {
            assert_eq!(lane(&result, n), lane(&raw, n));
        }
        assert_eq!(
            lane(&result, 0),
            vec![
                raw["moves"][0].clone(),
                json!({"frame":start,"index":0,"value":600.}),
                json!({"frame":509*200,"index":0,"value":null}),
                json!({"frame":509*280,"index":0,"value":1220.}),
                json!({"frame":end,"index":0,"value":900.}),
            ]
        );
        let mut copy = vec![0.; heard.len()];
        let mut replay = Chain::replay(&parse(&result), rate).unwrap();
        for b in copy.chunks_mut(128) {
            replay.fill(b);
        }
        assert!(
            copy.iter()
                .zip(&heard)
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
        assert_eq!(document(&source)["moves"], raw["moves"]);
    }
}

#[test]
fn touch_after_in_keeps_earlier_turns_and_exact_exit_wins() {
    let raw = source(48000, 144);
    let mut run = Chain::punch(&parse(&raw), 1, 2, 0).unwrap();
    run.fill(&mut vec![0.; 81007]);
    run.punch_move(0, Some(450.)).unwrap();
    run.fill(&mut vec![0.; 160000 - 81007]);
    run.stop();
    run.fill(&mut [0.; 512]);
    let candidate = document(&run.take().unwrap());
    let mut expected = raw["moves"].as_array().unwrap().clone();
    expected.insert(4, json!({"frame":81007,"index":0,"value":450.}));
    assert_eq!(candidate["moves"], Value::Array(expected));
    assert_eq!(candidate["stop_frame"], Value::Null);
}

#[test]
fn invalid_locked_partial_empty_or_cancelled_punch_never_replaces_a_take() {
    let mut raw = source(48000, 144);
    raw["stop_frame"] = 159999.into();
    raw["moves"].as_array_mut().unwrap().truncate(4);
    let t = parse(&raw);
    assert!(t.to_score(0, 1, 2).is_err());
    assert!(Chain::punch(&t, 0, 1, 0).is_err());
    assert!(Chain::punch(&t, 1, 2, 0).is_err());
    assert!(Chain::punch(&t, 1, 1, 5).is_err());
    let mut run = Chain::punch(&t, 1, 1, 2).unwrap();
    run.punch_move(2, Some(0.35)).unwrap();
    run.fill(&mut vec![0.; 79999]);
    run.stop();
    run.fill(&mut [0.; 256]);
    assert!(run.take().is_err());
    let mut empty = Chain::punch(&t, 1, 1, 2).unwrap();
    empty.fill(&mut vec![0.; 161000]);
    assert!(empty.take().is_err());
    raw["score"]["locked"] = true.into();
    let locked = parse(&raw);
    assert!(locked.to_score(0, 1, 1).is_err());
    assert!(Chain::punch(&locked, 1, 1, 0).is_err());
}

#[test]
fn a_full_take_does_not_drop_unrelated_gestures_to_make_room() {
    let mut raw = source(48000, 144);
    raw["moves"] = Value::Array(
        (0..65536)
            .map(|i| json!({"frame":i,"index":4,"value":if i%2==0 {0.91} else {0.65}}))
            .collect(),
    );
    let source = parse(&raw);
    let mut run = Chain::punch(&source, 1, 1, 0).unwrap();
    run.punch_move(0, Some(122.)).unwrap();
    run.fill(&mut vec![0.; 80000]);
    run.stop();
    run.fill(&mut [0.; 512]);
    assert!(run.take().unwrap_err().to_string().contains("65536"));
    assert_eq!(source.move_count(), 65536);
}

#[test]
fn a_stop_at_the_exit_does_not_append_an_unplayable_return_event() {
    let mut raw = source(48000, 144);
    raw["moves"] = json!([]);
    raw["stop_frame"] = 160000.into();
    let source = parse(&raw);
    let mut run = Chain::punch(&source, 2, 2, 0).unwrap();
    run.punch_move(0, Some(452.)).unwrap();
    run.fill(&mut vec![0.; 161000]);
    let result = document(&run.take().unwrap());
    assert_eq!(
        result["moves"],
        json!([{"frame":80000,"index":0,"value":452.}])
    );
    assert_eq!(parse(&result).frames(), source.frames());
}
