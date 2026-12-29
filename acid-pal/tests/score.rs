use acid_pal::score::{Error, Score};
use serde_json::{Value, json};
const LINE: &str = include_str!("../compositions/ap-001/line.json");

#[test]
fn strict_input() {
    let mut doc: Value = serde_json::from_str(LINE).unwrap();
    for bad in [
        json!("tie"),
        json!({"rest":{"accent":true}}),
        json!({"note":{"pitch":1}}),
        json!({"note":{"pitch":38,"gate":0}}),
        json!({"note":{"pitch":38,"slide":true}}),
        json!({"note":{"pitch":38,"acccent":true}}),
    ] {
        doc["patterns"][0]["steps"][0] = bad;
        assert!(Score::parse(&doc.to_string()).is_err());
    }
    doc["patterns"][0]["steps"] = json!(["rest"]);
    assert!(Score::parse(&doc.to_string()).is_err());
    assert!(Score::parse(&LINE.replace("0.89", "1.1")).is_err());
}

#[test]
fn round_trip_and_edits() {
    let score = Score::parse(LINE).unwrap();
    let original = score.json().unwrap();
    assert_eq!(Score::parse(&original).unwrap().json().unwrap(), original);
    assert!(matches!(
        score.mutate(4, 1, 15),
        Err(Error::Conflict { .. })
    ));
    let locked = Score::parse(&LINE.replace("\"locked\": false", "\"locked\": true")).unwrap();
    assert!(matches!(locked.transpose(0, 12), Err(Error::Locked)));
    assert!(score.transpose(0, -100).is_err());
    for n in -20..=20 {
        let back = score.transpose(0, n).unwrap().transpose(1, -n).unwrap();
        assert_eq!(
            back.json().unwrap(),
            original.replace("\"revision\": 0", "\"revision\": 2")
        );
    }
    for seed in 0..128 {
        let a = score.mutate(0, seed, 30).unwrap();
        assert_eq!(
            a.json().unwrap(),
            score.mutate(0, seed, 30).unwrap().json().unwrap()
        );
        Score::parse(&a.json().unwrap()).unwrap();
    }
    assert_ne!(
        score.mutate(0, 303, 15).unwrap().json().unwrap(),
        score.mutate(0, 304, 15).unwrap().json().unwrap()
    );
    assert_eq!(original, score.json().unwrap());
}

#[test]
fn mutation_preserves_every_onset_and_pitch_class() {
    let score = Score::parse(LINE).unwrap();
    let base: Value = serde_json::from_str(&score.json().unwrap()).unwrap();
    for seed in [0, 1, 303, u64::MAX] {
        let next: Value =
            serde_json::from_str(&score.mutate(0, seed, 100).unwrap().json().unwrap()).unwrap();
        for bar in 0..score.bars() {
            for i in 0..16 {
                let a = &base["patterns"][bar]["steps"][i];
                let b = &next["patterns"][bar]["steps"][i];
                if a.is_string() {
                    assert_eq!(a, b);
                } else {
                    assert_eq!(
                        a["note"]["pitch"].as_u64().unwrap() % 12,
                        b["note"]["pitch"].as_u64().unwrap() % 12
                    );
                    assert_eq!(a["note"]["slide"], b["note"]["slide"]);
                    assert_ne!(a, b);
                }
            }
        }
    }
}

#[test]
fn chain_validates_each_destination_including_the_wrap() {
    let mut doc: Value = serde_json::from_str(LINE).unwrap();
    doc["patterns"][0]["steps"][15] = json!({"note":{"pitch":50,"slide":true}});
    doc["patterns"][1]["steps"][0] = json!("rest");
    let point =
        |id| json!({"pattern":id,"cutoff_hz":320,"resonance":0.84,"env_mod":0.56,"accent":0.75});
    doc["performance"] = json!([point(1), point(1)]);
    let score = Score::parse(&doc.to_string()).unwrap();
    assert_eq!(score.bars(), 2);
    assert_eq!(
        Score::parse(&score.json().unwrap())
            .unwrap()
            .json()
            .unwrap(),
        score.json().unwrap()
    );
    for invalid in [
        json!([]),
        json!([point(0)]),
        json!([point(3)]),
        json!([point(2), point(1)]),
        json!([point(1), point(1), point(2)]),
    ] {
        doc["performance"] = invalid;
        assert!(Score::parse(&doc.to_string()).is_err());
    }
    for k in ["resonance", "env_mod", "accent", "cutoff_hz"] {
        doc["performance"] = json!([point(1)]);
        doc["performance"][0][k] = json!(-1);
        assert!(Score::parse(&doc.to_string()).is_err());
    }
}
