use acid_pal::{
    clock::{Action, Plan},
    score::{Error, Score, Transform::*},
};
use serde_json::{Value, json};

const LINE: &str = include_str!("../compositions/ap-001/line.json");
const EVOLUTION: &str = include_str!("../compositions/ap-001/pressure-evolution.json");

fn doc(s: &Score) -> Value {
    serde_json::from_str(&s.json().unwrap()).unwrap()
}

#[test]
fn reverse_reverses_slide_edges_but_keeps_ties_and_gates_on_their_notes() {
    let line = Score::parse(LINE).unwrap();
    let reversed = line.transform(0, Some(1), Reverse {}).unwrap();
    let score = doc(&reversed);
    let cells = &score["patterns"][0]["steps"];
    // Original cells 12–14 are 36 -> 38, tie. They become 38, tie -> 36.
    assert_eq!(
        cells[2],
        json!({"note":{"pitch":38,"slide":true,"accent":false,"gate":10}})
    );
    assert_eq!(cells[3], "tie");
    assert_eq!(cells[4]["note"]["pitch"], 36);
    assert_eq!(cells[4]["note"]["slide"], false);
    let plan = Plan::new(&reversed, 2, 48_000).unwrap();
    assert!(plan.events().iter().any(|e| e.tick == 4800
        && matches!(
            e.action,
            Action::Note {
                pitch: 36,
                legato: true,
                ..
            }
        )));
    assert_eq!(score["patterns"][1], doc(&line)["patterns"][1]);
    for (a, b) in [
        (Reverse {}, Reverse {}),
        (Invert { pivot: 41 }, Invert { pivot: 41 }),
        (Rotate { steps: -4 }, Rotate { steps: 4 }),
        (Transpose { semitones: 12 }, Transpose { semitones: -12 }),
    ] {
        let back = line
            .transform(0, Some(1), a)
            .unwrap()
            .transform(1, Some(1), b)
            .unwrap();
        let mut expected = doc(&line);
        expected["revision"] = json!(2);
        assert_eq!(doc(&back), expected);
    }
}

#[test]
fn accents_space_exactly_over_onsets_and_preserve_the_rest_of_the_score() {
    let line = Score::parse(LINE).unwrap();
    let original = doc(&line);
    for pulses in 0..=11 {
        for offset in [i32::MIN, -2, 0, 1, 11, i32::MAX] {
            let mut changed = doc(&line
                .transform(0, Some(1), Accents { pulses, offset })
                .unwrap());
            let mut hits = Vec::new();
            let mut n = 0;
            for (i, cell) in changed["patterns"][0]["steps"]
                .as_array_mut()
                .unwrap()
                .iter_mut()
                .enumerate()
            {
                if let Some(note) = cell.get_mut("note") {
                    if note["accent"] == true {
                        hits.push(n);
                    }
                    note["accent"] = original["patterns"][0]["steps"][i]["note"]["accent"].clone();
                    n += 1;
                }
            }
            assert_eq!(n, 11);
            assert_eq!(hits.len(), pulses as usize);
            if pulses > 0 {
                assert!(hits.contains(&offset.rem_euclid(n)));
                let gaps = hits
                    .iter()
                    .enumerate()
                    .map(|(i, h)| (hits[(i + 1) % hits.len()] - h).rem_euclid(n))
                    .collect::<Vec<_>>();
                assert!(gaps.iter().max().unwrap() - gaps.iter().min().unwrap() <= 1);
            }
            changed["revision"] = json!(0);
            assert_eq!(changed, original);
        }
    }
    assert!(
        line.transform(
            0,
            Some(1),
            Accents {
                pulses: 12,
                offset: 0
            }
        )
        .is_err()
    );
}

#[test]
fn seeded_changes_follow_the_stored_pattern_once_across_reordered_appearances() {
    let score = Score::parse(EVOLUTION).unwrap();
    let edit = Mutate {
        seed: u64::MAX,
        amount: 100,
    };
    let a = score.transform(0, Some(2), edit).unwrap();
    assert_eq!(
        a.json().unwrap(),
        score.transform(0, Some(2), edit).unwrap().json().unwrap()
    );
    let mut expected = doc(&score);
    let line = Score::parse(LINE)
        .unwrap()
        .mutate(0, u64::MAX, 100)
        .unwrap();
    // These patterns share the same notes, with different stored cutoff settings.
    let moved = doc(&line)["patterns"][0]["steps"].clone();
    assert_ne!(moved, expected["patterns"][1]["steps"]);
    expected["patterns"][1]["steps"] = moved;
    expected["revision"] = json!(1);
    assert_eq!(doc(&a), expected);
}

#[test]
fn invalid_edits_never_repair_or_partially_change_the_input() {
    let score = Score::parse(LINE).unwrap();
    let original = score.json().unwrap();
    for (pattern, edit) in [
        (0, Reverse {}),
        (3, Reverse {}),
        (1, Rotate { steps: 3 }), // tie at the start
        (1, Invert { pivot: 12 }),
        (1, Invert { pivot: 255 }),
        (1, Transpose { semitones: -128 }),
        (
            1,
            Mutate {
                seed: 0,
                amount: 101,
            },
        ),
    ] {
        assert!(score.transform(0, Some(pattern), edit).is_err());
    }
    assert!(matches!(
        score.transform(1, None, Reverse {}),
        Err(Error::Conflict { .. })
    ));
    assert_eq!(score.json().unwrap(), original);
    let mut locked = doc(&score);
    locked["locked"] = json!(true);
    assert!(matches!(
        Score::parse(&locked.to_string())
            .unwrap()
            .transform(0, Some(2), Reverse {}),
        Err(Error::Locked)
    ));

    // Bar 2 slides into the downbeat of pattern 1 on the next pass.
    let mut cross = doc(&score);
    cross["patterns"][1]["steps"][15]["note"]["slide"] = json!(true);
    let looped = Score::parse(&cross.to_string()).unwrap();
    assert!(matches!(
        looped.transform(0, Some(1), Rotate { steps: -1 }),
        Err(Error::Step {
            bar: 2,
            step: 16,
            ..
        })
    ));
    let reversed = looped.transform(0, Some(2), Reverse {}).unwrap();
    assert_eq!(
        doc(&reversed)["patterns"][1]["steps"][15]["note"]["slide"],
        true
    );
}

#[test]
fn every_valid_reverse_and_rotation_round_trips_across_evolution() {
    let score = Score::parse(EVOLUTION).unwrap();
    let expected = score
        .json()
        .unwrap()
        .replace("\"revision\": 0", "\"revision\": 2");
    let count = doc(&score)["patterns"].as_array().unwrap().len();
    let mut rejected = 0;
    for i in 1..=count {
        let rotations = (1..16).map(|steps| (Rotate { steps }, Rotate { steps: -steps }));
        for (change, inverse) in rotations.chain([(Reverse {}, Reverse {})]) {
            match score.transform(0, Some(i), change) {
                Ok(s) => {
                    let back = s.transform(1, Some(i), inverse).unwrap();
                    assert_eq!(back.json().unwrap(), expected);
                }
                Err(Error::Step { .. }) => rejected += 1, // Broken tie or slide at a new seam.
                Err(e) => panic!("pattern {i}: {change:?} failed with {e}"),
            }
        }
    }
    assert!(rejected > 0 && rejected < count * 16);
}

#[test]
fn empty_bars_and_exhausted_revisions_are_safe() {
    let mut data = doc(&Score::parse(LINE).unwrap());
    data["patterns"][0]["steps"] = json!(vec!["rest"; 16]);
    let silent = Score::parse(&data.to_string()).unwrap();
    assert!(
        silent
            .transform(
                0,
                Some(1),
                Accents {
                    pulses: 0,
                    offset: i32::MIN
                }
            )
            .is_ok()
    );
    assert!(
        silent
            .transform(
                0,
                Some(1),
                Accents {
                    pulses: 1,
                    offset: 0
                }
            )
            .is_err()
    );
    data["revision"] = json!(u64::MAX);
    let last = Score::parse(&data.to_string()).unwrap();
    assert!(matches!(
        last.transform(u64::MAX, Some(2), Reverse {}),
        Err(Error::Range("revision overflow"))
    ));
}

#[test]
fn variation_controls_preserve_the_grid_and_seed_across_lane_changes() {
    let original = Score::parse(LINE).unwrap();
    let vary = |seed, octave, accent, slide, gate| {
        let op = Vary {
            seed,
            octave,
            accent,
            slide,
            gate,
        };
        let updated = original.transform(0, Some(1), op).unwrap();
        let parsed = doc(&updated);
        assert_eq!(parsed["patterns"][1], doc(&original)["patterns"][1]);
        parsed["patterns"][0]["steps"].clone()
    };
    let base = doc(&original)["patterns"][0]["steps"].clone();
    assert_eq!(vary(303, 0, 0, 0, 0), base);
    for seed in (0..64).chain([u64::MAX]) {
        let a = vary(seed, 60, 40, 35, 50);
        assert_eq!(a, vary(seed, 60, 40, 35, 50));
        let b = vary(seed, 60, 0, 35, 50);
        let mut shifts = [0; 4];
        for i in 0..16 {
            if base[i].is_string() {
                assert_eq!(a[i], base[i]);
                continue;
            }
            let note = &a[i]["note"];
            let old = &base[i]["note"];
            let diff = note["pitch"].as_i64().unwrap() - old["pitch"].as_i64().unwrap();
            assert!([0, 12, -12].contains(&diff));
            shifts[i / 4] += usize::from(diff != 0);
            for field in ["pitch", "slide", "gate"] {
                assert_eq!(note[field], b[i]["note"][field]);
            }
            if note["slide"] == true {
                assert_eq!(note["gate"], old["gate"]);
            }
        }
        assert!(shifts.iter().all(|&v| v <= 1));
        assert_eq!(a[0]["note"]["pitch"], base[0]["note"]["pitch"]);
        assert_eq!(a[15]["note"]["slide"], base[15]["note"]["slide"]);
    }
    let op = Vary {
        seed: 303,
        octave: 101,
        accent: 20,
        slide: 30,
        gate: 40,
    };
    assert!(original.transform(0, Some(1), op).is_err());
    let extreme = Score::parse(EVOLUTION)
        .unwrap()
        .transform(
            0,
            None,
            Vary {
                seed: 7,
                octave: 100,
                accent: 100,
                slide: 100,
                gate: 100,
            },
        )
        .unwrap();
    assert_eq!(Plan::new(&extreme, 1, 48_000).unwrap().frames(), 2_880_000);
}
