#![cfg(feature = "variations")]

use acid_pal::score::{
    Score,
    studio::{Archive, MAX_BYTES, MAX_RECORDS, Request, transact},
};
use serde_json::{Value, json};

const LINE: &str = include_str!("../compositions/ap-001/line.json");
const EVOLUTION: &str = include_str!("../compositions/ap-001/pressure-evolution.json");

fn project(s: &str) -> Archive {
    Archive {
        base: s.into(),
        history: vec![],
    }
}

fn generate(pattern: usize) -> Request {
    Request::Generate {
        expected: 0,
        pattern,
        seed: 303,
        octave: 35,
        accent: 30,
        slide: 25,
        gate: 40,
    }
}

fn select(name: &str) -> Request {
    Request::Review {
        name: Some(name.into()),
    }
}

fn merge(name: &str, expected: u64, source_revision: u64) -> Request {
    Request::Merge {
        expected,
        source: name.into(),
        source_revision,
    }
}

fn doc(s: &str) -> Value {
    serde_json::from_str(s).unwrap()
}

#[test]
fn repeatable_siblings_share_the_unedited_main_and_swung_clock() {
    let a = transact(project(LINE), generate(1)).unwrap();
    let b = transact(project(LINE), generate(1)).unwrap();
    assert_eq!(a.archive.history, b.archive.history);
    assert_eq!(a.archive.history.len(), 6);
    assert_eq!(a.names, ["take-303", "take-304", "take-305"]);
    assert_eq!(a.selected.as_deref(), Some("take-303"));
    assert_eq!(a.main, Score::parse(LINE).unwrap().json().unwrap() + "\n");
    assert_eq!(a.candidate, b.candidate);
    assert_eq!(a.changes.len(), 1);
    assert_eq!(a.changes[0].steps.len(), 8);
    assert_eq!(a.clock.len(), 65);
    assert_eq!(*a.clock.last().unwrap(), 324507);
    assert!(a.clock[1] > a.clock[2] - a.clock[1]);
    let c = transact(a.archive.clone(), select("take-304")).unwrap();
    assert_ne!(a.candidate, c.candidate);
    assert_eq!(a.archive.history, c.archive.history);
    let d = transact(c.archive, generate(1)).unwrap();
    assert_eq!(d.selected.as_deref(), Some("take-303-2"));
    assert_eq!(d.candidate, a.candidate);
}

#[test]
fn preview_matches_the_guarded_merge_and_restore_keeps_both_revisions() {
    let a = transact(project(LINE), generate(1)).unwrap();
    for (expected, rev) in [(1, 1), (0, 0)] {
        assert!(transact(a.archive.clone(), merge("take-303", expected, rev)).is_err());
    }
    let b = transact(a.archive, merge("take-303", 0, 1)).unwrap();
    assert_eq!(a.candidate.as_ref(), Some(&b.main));
    assert_eq!(b.previous, Some(0));
    assert_eq!(b.archive.history.len(), 7);
    let c = transact(b.archive, select("take-304")).unwrap();
    assert!(
        c.conflict
            .unwrap()
            .contains("both branches changed pattern 1")
    );
    assert!(c.candidate.is_some());
    assert!(transact(c.archive.clone(), merge("take-304", 1, 1)).is_err());
    let undo = transact(c.archive, Request::Restore { expected: 1, to: 0 }).unwrap();
    assert_eq!(doc(&undo.main)["patterns"], doc(&a.main)["patterns"]);
    assert_eq!(undo.previous, Some(1));
    assert!(undo.restored);
    let redo = transact(undo.archive, Request::Restore { expected: 2, to: 1 }).unwrap();
    assert_eq!(doc(&redo.main)["patterns"], doc(&b.main)["patterns"]);
    assert_eq!(doc(&redo.main)["revision"], 3);
    assert_eq!(redo.archive.history.len(), 9);
    assert!(!redo.restored);
}

#[test]
fn disjoint_merge_auditions_the_combination_not_the_isolated_branch() {
    let a = transact(project(LINE), generate(1)).unwrap();
    let b = transact(a.archive, generate(2)).unwrap();
    let merged = transact(b.archive, merge("take-303", 0, 1)).unwrap();
    let v = transact(merged.archive, select("take-303-2")).unwrap();
    assert!(v.conflict.is_none());
    assert_eq!(v.changes.len(), 1);
    assert_eq!(v.changes[0].pattern, 2);
    let candidate = doc(v.candidate.as_ref().unwrap());
    assert_eq!(candidate["patterns"][0], doc(&merged.main)["patterns"][0]);
    assert_eq!(
        candidate["patterns"][1],
        doc(&b.candidate.unwrap())["patterns"][1]
    );
    let final_main = transact(v.archive, merge("take-303-2", 1, 1)).unwrap();
    assert_eq!(Some(final_main.main), v.candidate);
}

#[test]
fn deduplicate_sparse_takes_and_show_every_performance_occurrence() {
    let mut score = doc(LINE);
    score["patterns"][0]["steps"] = json!(vec!["rest"; 16]);
    assert!(transact(project(&score.to_string()), generate(1)).is_err());
    score["patterns"][0]["steps"][5] = json!({"note":{"pitch":36}});
    let a = transact(project(&score.to_string()), generate(1)).unwrap();
    assert_eq!(a.names.len(), 1);
    assert_eq!(a.archive.history.len(), 2);
    let v = transact(project(EVOLUTION), generate(2)).unwrap();
    assert_eq!(v.changes[0].bars, [2, 5, 31]);
    assert_eq!(v.clock.last(), Some(&2880000));
    assert_eq!(v.order.len(), 36);
}

#[test]
fn reject_invalid_history_locks_and_oversize_inputs() {
    let mut a = transact(project(LINE), generate(1)).unwrap().archive;
    a.history.swap(0, 1);
    assert!(transact(a, select("take-303")).is_err());
    let mut b = project(LINE);
    b.history.resize(513, String::new());
    assert!(transact(b, generate(1)).is_err());
    let mut c = project(LINE);
    c.base.push_str(&" ".repeat(1024 * 1024 - c.base.len()));
    assert!(transact(c, generate(1)).is_err());
    let mut score = doc(LINE);
    score["locked"] = json!(true);
    let locked = project(&score.to_string());
    assert!(transact(locked.clone(), Request::Review { name: None }).is_ok());
    assert!(transact(locked, generate(1)).is_err());
    score["locked"] = json!(false);
    score["revision"] = json!(1u64 << 53);
    assert!(transact(project(&score.to_string()), Request::Review { name: None }).is_err());
    let mut long = doc(EVOLUTION);
    long["bpm"] = json!(40);
    assert!(transact(project(&long.to_string()), Request::Review { name: None }).is_err());
}

fn proposal(revision: u64) -> Request {
    Request::Proposals {
        expected: 0,
        proposals: vec![acid_pal::score::studio::Proposal {
            branch: "glide".into(),
            revision,
        }],
    }
}

fn handoff() -> Archive {
    let mut a = project(LINE);
    a.history.push(
        json!({"version":2,"id":1,"agent":{"actor":"codex","operation_id":"fork"},
        "operation":{"branch":"main","expected":0,"action":{"kind":"fork","name":"glide"}}})
        .to_string(),
    );
    a.history.push(json!({"version":2,"id":2,"agent":{"actor":"codex","operation_id":"edit","note":"Listen to the turnaround."},
        "operation":{"branch":"glide","expected":0,"action":{"kind":"transform","pattern":1,"change":{"kind":"reverse"}}}}).to_string());
    a
}

#[test]
fn agent_proposals_require_a_valid_actor_edit_and_exact_revisions() {
    let a = handoff();
    assert!(transact(a.clone(), proposal(0)).is_err());
    let v = transact(a.clone(), proposal(1)).unwrap();
    assert_eq!(v.agent.unwrap().actor, "codex");
    assert_eq!(v.archive.history, a.history);
    let approved = transact(v.archive, merge("glide", 0, 1)).unwrap();
    assert_eq!(v.candidate, Some(approved.main));
    assert!(transact(approved.archive, proposal(1)).is_err());
    for (field, invalid) in [
        ("operation_id", "fork"),
        ("actor", "another"),
        ("note", "  "),
    ] {
        let mut bad = a.clone();
        let mut record = doc(&bad.history[1]);
        record["agent"][field] = json!(invalid);
        bad.history[1] = record.to_string();
        assert!(transact(bad, proposal(1)).is_err());
    }
    let mut bad = a;
    let mut record = doc(&bad.history[1]);
    record["operation"]["branch"] = json!("main");
    bad.history[1] = record.to_string();
    assert!(transact(bad, select("glide")).is_err());
}

#[test]
fn review_must_leave_room_to_store_the_human_merge() {
    let mut a = handoff();
    let size = a.base.len() + a.history.iter().map(String::len).sum::<usize>();
    let b = transact(a.clone(), merge("glide", 0, 1)).unwrap();
    // Approval alone fits exactly. There would be no space to undo it.
    a.base
        .push_str(&" ".repeat(MAX_BYTES - size - b.archive.history[2].len()));
    let review = transact(a.clone(), select("glide")).unwrap();
    assert!(review.conflict.unwrap().contains("1 MiB"));
    assert!(review.candidate.is_some());
    assert!(transact(a.clone(), merge("glide", 0, 1)).is_err());
    assert!(transact(a, proposal(1)).is_err());
}

#[test]
fn generation_reserves_room_for_approval_and_one_undo() {
    let mut a = project(LINE);
    for id in 1..=MAX_RECORDS - 8 {
        a.history.push(
            json!({"version":1,"id":id,"operation":{"branch":"main","expected":0,
            "action":{"kind":"fork","name":format!("fork-{id}")}}})
            .to_string(),
        );
    }
    let v = transact(a.clone(), generate(1)).unwrap();
    let merged = transact(v.archive, merge("take-305", 0, 1)).unwrap();
    assert_eq!(merged.previous, Some(0));
    let undo = transact(merged.archive, Request::Restore { expected: 1, to: 0 }).unwrap();
    assert_eq!(undo.archive.history.len(), MAX_RECORDS);
    assert_eq!(undo.previous, None);
    let full = transact(undo.archive, select("take-303")).unwrap();
    assert!(full.conflict.unwrap().contains("History full"));
    assert!(full.candidate.is_some());
    a.history.push(
        json!({"version":1,"id":a.history.len()+1,"operation":{"branch":"main",
        "expected":0,"action":{"kind":"fork","name":"one-more"}}})
        .to_string(),
    );
    assert!(transact(a, generate(1)).is_err());
}

#[test]
fn an_unplayed_edit_is_source_only_even_after_reopening() {
    let mut a = handoff();
    let mut base = doc(&a.base);
    base["performance"] =
        json!([{"pattern":2,"cutoff_hz":115,"resonance":0.8,"env_mod":0.7,"accent":0.8}]);
    a.base = base.to_string();
    let view = transact(a.clone(), select("glide")).unwrap();
    assert_eq!(
        view.conflict.as_deref(),
        Some("No changes in the playing order.")
    );
    assert!(view.candidate.is_some());
    assert_eq!(view.archive.history, a.history);
    assert!(transact(a.clone(), merge("glide", 0, 1)).is_err());
    assert!(transact(a.clone(), generate(1)).is_err());
    assert!(transact(a, generate(2)).is_ok());
}

#[test]
fn an_unused_pattern_does_not_make_a_second_musical_proposal() {
    use acid_pal::score::studio::Proposal;
    let mut a = handoff();
    let mut base = doc(&a.base);
    base["performance"] =
        json!([{"pattern":1,"cutoff_hz":115,"resonance":0.8,"env_mod":0.7,"accent":0.8}]);
    a.base = base.to_string();
    for i in 0..2 {
        let mut record = doc(&a.history[i]);
        record["id"] = json!(3 + i);
        record["agent"]["operation_id"] = json!(format!("alt-{i}"));
        let op = &mut record["operation"];
        if i == 0 {
            op["action"]["name"] = json!("alt");
        } else {
            op["branch"] = json!("alt");
        }
        a.history.push(record.to_string());
    }
    a.history.push(json!({"version":2,"id":5,"agent":{"actor":"codex","operation_id":"unused","note":"Unused."},
        "operation":{"branch":"alt","expected":1,"action":{"kind":"transform","pattern":2,"change":{"kind":"reverse"}}}}).to_string());
    assert!(transact(a.clone(), select("alt")).is_ok());
    let request = Request::Proposals {
        expected: 0,
        proposals: vec![
            Proposal {
                branch: "glide".into(),
                revision: 1,
            },
            Proposal {
                branch: "alt".into(),
                revision: 2,
            },
        ],
    };
    assert!(matches!(
        transact(a, request),
        Err(acid_pal::score::studio::Error::Input(
            "Submit distinct musical variations."
        ))
    ));
}
