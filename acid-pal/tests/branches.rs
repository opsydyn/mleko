use acid_pal::score::{
    Error as ScoreError, Score, Transform,
    branches::{Action, Error, Operation, Project},
};
use serde_json::json;

const LINE: &str = include_str!("../compositions/ap-001/line.json");
const EVOLUTION: &str = include_str!("../compositions/ap-001/pressure-evolution.json");

fn op(branch: &str, expected: u64, action: Action) -> Operation {
    Operation {
        branch: branch.into(),
        expected,
        action,
    }
}
fn fork(name: &str) -> Action {
    Action::Fork { name: name.into() }
}
fn transpose(pattern: usize, semitones: i8) -> Action {
    Action::Transform {
        pattern,
        change: Transform::Transpose { semitones },
    }
}
fn merge(source: &str, source_revision: u64) -> Action {
    Action::Merge {
        source: source.into(),
        source_revision,
    }
}
fn music(score: &Score) -> serde_json::Value {
    let mut result: serde_json::Value = serde_json::from_str(&score.json().unwrap()).unwrap();
    result.as_object_mut().unwrap().remove("revision");
    result
}

#[test]
fn fork_transform_preview_merge_revert_and_replay() {
    let original = Score::parse(EVOLUTION).unwrap();
    let mut project = Project::new(original.clone());
    let edits = [
        op("main", 0, fork("up")),
        op("up", 0, transpose(2, 7)),
        op("main", 0, merge("up", 1)),
        op("main", 1, Action::Revert { to: 0 }),
    ];
    project.apply(&edits[0]).unwrap();
    assert!(project.diff("main", "up").unwrap().is_empty());
    let preview = project.preview(&edits[1]).unwrap();
    assert_eq!(preview.len(), 1);
    assert_eq!(preview[0].pattern, 2);
    assert_eq!(preview[0].bars, [2, 5, 31]);
    assert_eq!(preview[0].steps.len(), 11);
    assert_eq!(project.score("up").unwrap().revision(), 0);
    project.apply(&edits[1]).unwrap();
    assert_eq!(project.diff("main", "up").unwrap(), preview);
    assert_eq!(project.preview(&edits[2]).unwrap(), preview);
    assert_eq!(
        project.score("main").unwrap().json().unwrap(),
        original.json().unwrap()
    );
    project.apply(&edits[2]).unwrap();
    assert!(project.diff("main", "up").unwrap().is_empty());
    project.apply(&edits[3]).unwrap();
    assert_eq!(project.score("main").unwrap().revision(), 2);
    assert_eq!(music(project.score("main").unwrap()), music(&original));
    assert_eq!(
        music(project.revision("main", 1).unwrap()),
        music(project.score("up").unwrap())
    );
    assert_eq!(project.diff("main", "up").unwrap(), preview);

    let mut replay = Project::new(original);
    for edit in edits {
        let stored = serde_json::to_string(&edit).unwrap();
        replay
            .apply(&serde_json::from_str(&stored).unwrap())
            .unwrap();
    }
    for name in ["main", "up"] {
        assert_eq!(
            replay.score(name).unwrap().json().unwrap(),
            project.score(name).unwrap().json().unwrap()
        );
    }
}

#[test]
fn three_way_merge_keeps_independent_work_and_tracks_the_last_merge_base() {
    let line = Score::parse(LINE).unwrap();
    let mut p = Project::new(line.clone());
    for action in [
        op("main", 0, fork("low")),
        op("low", 0, transpose(2, -5)),
        op("main", 0, transpose(1, 7)),
    ] {
        p.apply(&action).unwrap();
    }
    let join = op("main", 1, merge("low", 1));
    assert_eq!(p.diff("main", "low").unwrap().len(), 2);
    assert_eq!(p.preview(&join).unwrap().len(), 1);
    p.apply(&join).unwrap();
    let expected = line
        .transform(0, Some(1), Transform::Transpose { semitones: 7 })
        .unwrap()
        .transform(1, Some(2), Transform::Transpose { semitones: -5 })
        .unwrap();
    assert_eq!(
        p.score("main").unwrap().json().unwrap(),
        expected.json().unwrap()
    );
    assert_ne!(
        music(p.revision("main", 1).unwrap()),
        music(p.revision("low", 1).unwrap())
    );
    assert!(matches!(
        p.apply(&op("main", 2, merge("low", 1))),
        Err(Error::Unchanged)
    ));
    p.apply(&op("low", 1, transpose(2, 2))).unwrap();
    p.apply(&op("main", 2, merge("low", 2))).unwrap();
    assert_eq!(p.diff("main", "low").unwrap()[0].pattern, 1);
    let before = p.score("main").unwrap().json().unwrap();
    p.apply(&op("low", 2, transpose(1, -2))).unwrap();
    assert!(matches!(
        p.apply(&op("main", 3, merge("low", 3))),
        Err(Error::Diverged(1))
    ));
    assert_eq!(p.score("main").unwrap().json().unwrap(), before);
}

#[test]
fn merge_rechecks_a_slide_when_its_destination_changed_on_the_other_branch() {
    let mut p = Project::new(Score::parse(LINE).unwrap());
    let rotate = |pattern, steps| Action::Transform {
        pattern,
        change: Transform::Rotate { steps },
    };
    p.apply(&op("main", 0, fork("turn"))).unwrap();
    // The cut after step 12 leaves a slide ending pattern 1. On the other
    // branch pattern 2 now starts with a rest. Both branches alone are valid.
    p.apply(&op("turn", 0, rotate(1, 4))).unwrap();
    p.apply(&op("main", 0, rotate(2, -1))).unwrap();
    let join = op("main", 1, merge("turn", 1));
    assert!(matches!(
        p.apply(&join),
        Err(Error::Score(ScoreError::Step {
            bar: 1,
            step: 16,
            ..
        }))
    ));
    assert_eq!(p.score("main").unwrap().revision(), 1);
}

#[test]
fn rejected_edits_leave_history_untouched() {
    let mut p = Project::new(Score::parse(LINE).unwrap());
    p.apply(&op("main", 0, fork("idea"))).unwrap();
    p.apply(&op("idea", 0, transpose(2, -5))).unwrap();
    for invalid in [
        op("main", 0, fork("idea")),
        op("main", 0, fork("../outside")),
        op("main", 1, fork("stale")),
        op("idea", 0, transpose(1, 12)),
        op("no", 0, Action::Revert { to: 0 }),
        op("main", 1, merge("idea", 1)),
        op("main", 0, merge("idea", 0)),
        op("main", 0, Action::Revert { to: 1 }),
        op("main", 0, transpose(1, 0)),
    ] {
        assert!(p.preview(&invalid).is_err());
        assert!(p.apply(&invalid).is_err());
    }
    assert_eq!(p.branches().collect::<Vec<_>>(), [("idea", 1), ("main", 0)]);
    let mut locked: serde_json::Value = serde_json::from_str(LINE).unwrap();
    locked["locked"] = json!(true);
    let mut p = Project::new(Score::parse(&locked.to_string()).unwrap());
    for action in [
        fork("other"),
        transpose(1, 12),
        merge("x", 0),
        Action::Revert { to: 0 },
    ] {
        assert!(matches!(
            p.apply(&op("main", 0, action)),
            Err(Error::Score(ScoreError::Locked))
        ));
    }
}

#[test]
fn criss_cross_merges_never_choose_a_base_by_write_order() {
    let mut p = Project::new(Score::parse(LINE).unwrap());
    for change in [
        op("main", 0, fork("alt")),
        op("main", 0, transpose(1, 5)),
        op("alt", 0, transpose(2, 7)),
        op("main", 1, fork("before")),
        op("main", 1, merge("alt", 1)),
        op("alt", 1, merge("before", 1)),
        op("alt", 2, transpose(2, -2)),
    ] {
        p.apply(&change).unwrap();
    }
    assert!(matches!(
        p.apply(&op("main", 2, merge("alt", 3))),
        Err(Error::AmbiguousBase)
    ));
    assert_eq!(p.score("main").unwrap().revision(), 2);
}
