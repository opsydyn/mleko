use acid_pal::score::{Error, Phrase, Score};
use serde_json::{Value, json};

const SOURCE: &str = include_str!("../compositions/ap-001/pressure-evolution.json");

fn base() -> Score {
    Score::parse(SOURCE)
        .unwrap()
        .arrange(0, &[13, 2, 4, 10, 8, 14])
        .unwrap()
        .label(1, 1, 2, Some("Intro"))
        .unwrap()
        .label(2, 4, 6, Some("Peak"))
        .unwrap()
}

fn spans(score: &Score) -> Vec<(usize, usize)> {
    score.sections().iter().map(|s| (s.first, s.last)).collect()
}

fn data(score: &Score) -> Value {
    serde_json::from_str(&score.json().unwrap()).unwrap()
}

#[test]
fn labels_validate_on_edit_and_import_without_changing_legacy_documents() {
    let source = Score::parse(SOURCE).unwrap();
    assert!(!source.json().unwrap().contains("sections"));
    let s = base();
    for (first, last, name) in [
        (0, 1, "A"),
        (2, 3, "A"),
        (3, 4, "B"),
        (4, 7, "B"),
        (3, 2, "B"),
        (3, 3, ""),
        (3, 3, "../bad"),
        (3, 3, " test"),
        (3, 3, "a\nb"),
        (3, 3, "longer than twenty four letters"),
    ] {
        assert!(s.label(3, first, last, Some(name)).is_err());
    }
    assert!(s.label(3, 1, 1, None).is_err());
    let renamed = s.label(3, 1, 2, Some("Break 02")).unwrap();
    assert_eq!(renamed.sections()[0].name, "Break 02");
    let cleared = renamed.label(4, 4, 6, None).unwrap();
    assert_eq!(spans(&cleared), [(1, 2)]);
    let mut doc = data(&s);
    doc["sections"][1]["first"] = json!(2);
    assert!(Score::parse(&doc.to_string()).is_err());
    assert_eq!(s.revision(), 3);
    assert_eq!(spans(&s), [(1, 2), (4, 6)]);
}

#[test]
fn section_copy_splice_clip_and_resize_follow_the_automation_and_playback_order() {
    let s = base();
    let expanded = s.duplicate_section(3, 1).unwrap();
    assert_eq!(expanded.order(), [13, 2, 13, 2, 4, 10, 8, 14]);
    assert_eq!(spans(&expanded), [(1, 2), (3, 4), (6, 8)]);
    let doc = data(&expanded);
    let points = doc["performance"].as_array().unwrap();
    assert_eq!(points[..2], points[2..4]);
    assert_eq!(
        points[4..],
        data(&s)["performance"].as_array().unwrap()[2..]
    );
    assert_eq!(doc["patterns"], data(&s)["patterns"]);
    let inserted = s.splice_bar(3, 1, Some(8)).unwrap();
    assert_eq!(spans(&inserted), [(1, 3), (5, 7)]);
    assert_eq!(inserted.order(), [13, 8, 2, 4, 10, 8, 14]);
    assert_eq!(
        data(&inserted.splice_bar(4, 2, None).unwrap())["performance"],
        data(&s)["performance"]
    );
    assert_eq!(spans(&s.clip(2, 5).unwrap()), [(1, 1), (3, 4)]);
    assert_eq!(
        spans(&s.clip(2, 5).unwrap().splice_bar(3, 1, None).unwrap()),
        [(2, 3)]
    );
    assert_eq!(
        spans(&s.arrange(3, &[13; 10]).unwrap()),
        [(1, 2), (4, 6), (7, 8), (10, 10)]
    );
    let full = s.arrange(3, &[13; 256]).unwrap();
    assert!(full.duplicate_section(4, 1).is_err());
    assert!(full.splice_bar(4, 1, Some(1)).is_err());
    assert!(s.clip(1, 1).unwrap().splice_bar(3, 1, None).is_err());
}

#[test]
fn phrases_tile_trim_and_preserve_every_unselected_lane_and_bar() {
    let s = base()
        .automate(
            3,
            1,
            6,
            [Some(2100.), Some(0.94), Some(0.5), Some(771.), Some(0.8)],
        )
        .unwrap();
    for lane in [Some(0), Some(1), Some(2), Some(3), Some(4), None] {
        let captured = s.phrase(1, 2, lane).unwrap().json().unwrap();
        let p = Phrase::parse(&captured).unwrap();
        let changed = s.paste(4, 3, 5, &p).unwrap();
        assert_eq!(s.order(), changed.order());
        assert_eq!(s.sections(), changed.sections());
        for bar in 1..=6 {
            for j in 0..5 {
                let from = if (3..=5).contains(&bar) && lane.is_none_or(|x| x == j) {
                    1 + (bar - 3) % 2
                } else {
                    bar
                };
                assert_eq!(
                    changed.phrase(bar, bar, Some(j)).unwrap().json().unwrap(),
                    s.phrase(from, from, Some(j)).unwrap().json().unwrap()
                );
            }
        }
        let one = s.paste(4, 5, 5, &p).unwrap();
        assert_eq!(
            one.phrase(5, 5, lane).unwrap().json().unwrap(),
            s.phrase(1, 1, lane).unwrap().json().unwrap()
        );
    }
}

#[test]
fn reject_invalid_phrases_and_guard_every_edit() {
    for points in [
        json!([]),
        json!([[null, null, null, null, null]]),
        json!([[0, 1, 1, 600, 0]]),
        json!([[100, 1, 1, 200.3, 1]]),
        json!([[100, 1, 1, 600, 0], [100, null, 1, 600, 0]]),
        json!([[100, 1, 1, 600, 1.1]]),
        json!([[100, 1, 1, 600]]),
    ] {
        assert!(
            Phrase::parse(
                &json!({"format":"acid-pal/automation-phrase/1","points":points}).to_string()
            )
            .is_err()
        );
    }
    let s = base();
    assert!(s.phrase(1, 2, Some(5)).is_err());
    let p = s.phrase(1, 3, None).unwrap();
    let mut doc = data(&s);
    doc["locked"] = json!(true);
    let locked = Score::parse(&doc.to_string()).unwrap();
    for (score, rev) in [(&s, 2), (&locked, 3)] {
        for edit in [
            score.label(rev, 1, 2, None),
            score.duplicate_section(rev, 1),
            score.splice_bar(rev, 1, None),
            score.paste(rev, 4, 6, &p),
        ] {
            assert!(matches!(edit, Err(Error::Conflict { .. } | Error::Locked)));
        }
    }
    assert!(s.paste(3, 0, 3, &p).is_err());
    assert!(s.paste(3, 2, 7, &p).is_err());
}

#[test]
fn section_swap_is_reversible_and_carries_automation_across_a_gap() {
    let a = base();
    let b = a.move_section(3, 1, true).unwrap();
    assert_eq!(b.order(), [10, 8, 14, 4, 13, 2]);
    assert_eq!(spans(&b), [(1, 3), (5, 6)]);
    assert_eq!(b.sections()[1].name, "Intro");
    let undo = data(&b.move_section(4, 5, false).unwrap());
    for key in ["performance", "patterns", "sections"] {
        assert_eq!(data(&a)[key], undo[key]);
    }
    for (rev, first, later) in [(2, 1, true), (3, 2, true), (3, 1, false), (3, 4, true)] {
        assert!(a.move_section(rev, first, later).is_err());
    }
    // Pattern 4 ends in a slide. A new rest at 13 is legal until the swap.
    let mut doc = data(&a);
    doc["patterns"][12]["steps"][0] = json!("rest");
    doc["patterns"][12]["steps"][1] = json!("rest");
    let rest = Score::parse(&doc.to_string()).unwrap();
    assert!(matches!(
        rest.move_section(3, 1, true),
        Err(Error::Step { bar: 4, .. })
    ));
    assert_eq!(rest.revision(), 3);
}

#[test]
fn easing_preserves_endpoints_and_unselected_lanes() {
    use acid_pal::score::Curve;
    let a = base()
        .automate(3, 1, 1, [Some(100.), Some(0.1), None, Some(100.), None])
        .unwrap();
    let target = [Some(1600.), Some(0.9), None, Some(400.), None];
    for (curve, fraction) in [
        (Curve::Linear, 0.25),
        (Curve::EaseIn, 0.0625),
        (Curve::EaseOut, 0.4375),
        (Curve::Smooth, 0.15625),
    ] {
        let b = a.curve(4, 1, 5, target, curve).unwrap();
        let bars = &data(&b)["performance"];
        assert_eq!(bars[0], data(&a)["performance"][0]);
        assert_eq!(bars[5], data(&a)["performance"][5]);
        assert_eq!(bars[4]["cutoff_hz"], 1600);
        assert_eq!(bars[4]["decay_ms"], 400);
        assert_eq!(
            bars[1]["cutoff_hz"],
            (100.0 * 16f64.powf(fraction)).round() as u16
        );
        assert_eq!(bars[1]["resonance"], 0.1 + 0.8 * fraction);
        assert_eq!(bars[1]["accent"], data(&a)["performance"][1]["accent"]);
        assert_eq!(
            data(&a.curve(4, 2, 2, target, curve).unwrap()),
            data(&a.automate(4, 2, 2, target).unwrap())
        );
    }
}

#[test]
fn moves_cover_adjacent_and_gapped_ranges_with_duplicate_names() {
    let source = Score::parse(SOURCE).unwrap();
    let mut order = vec![1; 256];
    for (i, p) in order.iter_mut().enumerate() {
        *p = 1 + i % 19;
    }
    let full = source.arrange(0, &order).unwrap();
    for (a, b, c, d) in [
        (1, 1, 2, 2),
        (1, 10, 11, 256),
        (1, 1, 256, 256),
        (19, 38, 61, 83),
        (2, 240, 244, 251),
    ] {
        let s = full
            .label(1, a, b, Some("A"))
            .unwrap()
            .label(2, c, d, Some("A"))
            .unwrap();
        let moved = s.move_section(3, c, false).unwrap();
        let reference = [
            &order[..a - 1],
            &order[c - 1..d],
            &order[b..c - 1],
            &order[a - 1..b],
            &order[d..],
        ]
        .concat();
        assert_eq!(moved.order(), reference);
        let back = moved.move_section(4, a, true).unwrap();
        assert_eq!(data(&s)["performance"], data(&back)["performance"]);
        assert_eq!(s.sections(), back.sections());
    }
    let mut doc = data(&base());
    doc["locked"] = json!(true);
    let s = Score::parse(&doc.to_string()).unwrap();
    assert!(matches!(s.move_section(3, 1, true), Err(Error::Locked)));
}
