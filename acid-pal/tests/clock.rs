use acid_pal::{
    clock::{Action, Plan},
    score::Score,
};
const LINE: &str = include_str!("../compositions/ap-001/line.json");

#[test]
fn swung_boundaries_gate_ties_and_glides() {
    let score = Score::parse(LINE).unwrap();
    let plan = Plan::new(&score, 2, 48000).unwrap();
    let ev = plan.events();
    assert_eq!(ev[1].frame, 0);
    assert_eq!(ev[2].tick, 1296 * 7 / 12);
    assert_eq!(ev[3].tick, 2400);
    assert_eq!(ev[4].tick, 2400 + 1296);
    assert!(matches!(ev[4].action, Action::Note { legato: true, .. }));
    let end_tie = 12 * 1200 + 1296 + 1104 * 10 / 12;
    assert!(
        ev.iter()
            .any(|e| e.tick == end_tie && e.action == Action::Release)
    );
    assert_eq!(plan.frames(), 324507);
}

#[test]
fn zero_accumulated_rounding_across_long_chains() {
    for bpm in [40, 87, 127, 142, 173, 300] {
        for swing in [50, 53, 67, 75] {
            let score = Score::parse(
                &LINE
                    .replace("142", &bpm.to_string())
                    .replace("54", &swing.to_string()),
            )
            .unwrap();
            for rate in [44100, 48000, 96000] {
                let p = Plan::new(&score, 128, rate).unwrap();
                let ideal = |tick: u64| tick as f64 / 4800.0 * 60.0 * rate as f64 / bpm as f64;
                assert!((p.frames() as f64 - ideal(256 * 19200)).abs() < 0.500001);
                let mut prev = 0;
                let mut on = false;
                for e in p.events() {
                    assert!(e.frame >= prev && e.frame < p.frames());
                    assert!((e.frame as f64 - ideal(e.tick)).abs() < 0.500001);
                    match e.action {
                        Action::Note { legato, .. } => {
                            assert_eq!(on, legato);
                            on = true
                        }
                        Action::Release => {
                            assert!(on);
                            on = false
                        }
                        Action::Sweep { .. } => assert_eq!(e.tick % 19200, 0),
                    }
                    prev = e.frame;
                }
                assert!(!on);
            }
        }
    }
}

#[test]
fn slide_wraps_without_retrigger_then_releases_on_final_pass() {
    let s = Score::parse(&LINE.replace("\"pitch\":38,\"gate\":8", "\"pitch\":38,\"slide\":true"))
        .unwrap();
    let plan = Plan::new(&s, 2, 44100).unwrap();
    assert!(
        plan.events()
            .iter()
            .any(|e| e.tick == 38400 && matches!(e.action, Action::Note { legato: true, .. }))
    );
    assert_eq!(plan.events().last().unwrap().action, Action::Release);
    assert!(Plan::new(&s, usize::MAX, 48000).is_err());
}

#[test]
fn performance_points_are_connected_through_the_last_frame() {
    use serde_json::{Value, json};
    let mut doc: Value = serde_json::from_str(LINE).unwrap();
    let bar =
        |id, res| json!({"pattern":id,"cutoff_hz":120,"resonance":res,"env_mod":0.5,"accent":0.8});
    doc["performance"] = json!([bar(2, 0.4), bar(1, 0.7), bar(2, 0.9)]);
    let score = Score::parse(&doc.to_string()).unwrap();
    let plan = Plan::new(&score, 2, 44100).unwrap();
    let points: Vec<_> = plan
        .events()
        .iter()
        .filter_map(|e| match e.action {
            Action::Sweep { from, to, frames } => Some((e.frame, from, to, frames)),
            _ => None,
        })
        .collect();
    assert_eq!(points.len(), 6);
    for (i, (start, from, to, frames)) in points.iter().enumerate() {
        assert_eq!(from.resonance, [0.4, 0.7, 0.9][i % 3]);
        assert_eq!(*to, points[(i + 1) % 6].1);
        assert_eq!(
            start + frames,
            points.get(i + 1).map_or(plan.frames(), |p| p.0)
        );
    }
}
