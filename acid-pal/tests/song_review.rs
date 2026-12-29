use acid_pal::{
    audition::Window,
    history::{Action, History, Request, Source},
    score::{
        Edit, Score,
        proposal::{Review, SongRecipe},
    },
};
use serde_json::{Value, json};
const SONG: &str = include_str!("../compositions/ap-001/the-harmonica.json");
const USES: [usize; 10] = [81, 82, 83, 85, 86, 89, 90, 93, 97, 99];

fn proposal(s: &Score, change: Value) -> Result<Review, acid_pal::score::Error> {
    s.propose_song(
        "editor",
        SongRecipe {
            expected: s.revision(),
            operation_id: "phrase".into(),
            note: "Listen to the glide.".into(),
            change: serde_json::from_value(change).unwrap(),
        },
    )
}
fn change(scope: &str) -> Value {
    json!({"kind":"step","scope":scope,"bar":81,"step":10,
       "value":{"note":{"pitch":50,"accent":true,"gate":8,"slide":false}}})
}

#[test]
fn shared_and_local_validate_every_use_and_leave_the_timeline_untouched() {
    let a = Score::parse(SONG).unwrap();
    for scope in ["local", "shared"] {
        let packet = proposal(&a, change(scope)).unwrap();
        let copy = Review::parse(&serde_json::to_string(&packet).unwrap()).unwrap();
        let b = copy.preview(&a, 66).unwrap();
        let impact = copy.impact(&a).unwrap().unwrap();
        let local = scope == "local";
        assert_eq!(impact.uses, USES);
        assert_eq!(impact.steps, [10]);
        assert_eq!(
            impact.affected,
            if local { vec![81] } else { USES.to_vec() }
        );
        assert_eq!(b.patterns().len(), if local { 21 } else { 20 });
        assert_eq!(b.revision(), 67);
        assert_eq!(packet.range(&a, &b).unwrap(), (80, 82));
        let p = a.order();
        let q = b.order();
        for i in 0..192 {
            assert_eq!(
                a.patterns()[p[i] - 1].steps != b.patterns()[q[i] - 1].steps,
                impact.affected.contains(&(i + 1))
            );
            assert_eq!(q[i], if local && i == 80 { 21 } else { p[i] });
        }
        let before: Value = serde_json::from_str(&a.json().unwrap()).unwrap();
        let mut after: Value = serde_json::from_str(&b.json().unwrap()).unwrap();
        after["performance"][80]["pattern"] = json!(13);
        assert_eq!(before["performance"], after["performance"]);
        assert_eq!(before["sections"], after["sections"]);
    }
}

#[test]
fn invalid_scopes_edits_seams_and_locked_scores_do_not_stage() {
    let score = Score::parse(SONG).unwrap();
    for (field, val) in [
        ("bar", json!(0)),
        ("bar", json!(193)),
        ("step", json!(17)),
        ("step", json!(0)),
        ("value", json!({"note":{"pitch":120}})),
    ] {
        let mut op = change("local");
        op[field] = val;
        assert!(proposal(&score, op).is_err());
    }
    let mut op = change("local");
    op["value"] = json!({"note":{"pitch":46,"gate":10}});
    assert!(proposal(&score, op).is_err());
    let mut doc: Value = serde_json::from_str(SONG).unwrap();
    doc["locked"] = json!(true);
    assert!(proposal(&Score::parse(&doc.to_string()).unwrap(), change("shared")).is_err());
    doc["locked"] = json!(false);
    let extra = doc["patterns"][0].clone();
    doc["patterns"].as_array_mut().unwrap().resize(64, extra);
    let full = Score::parse(&doc.to_string()).unwrap();
    assert!(proposal(&full, change("local")).is_err());
    assert!(proposal(&full, change("shared")).is_ok());
    // The local bar resolves the slide to a note. A later repeat would resolve to a rest.
    let mut doc: Value = serde_json::from_str(SONG).unwrap();
    let mut rest = doc["patterns"][12].clone();
    rest["steps"] = json!(vec!["rest"; 16]);
    doc["patterns"].as_array_mut().unwrap().push(rest);
    doc["performance"][99]["pattern"] = json!(21);
    let s = Score::parse(&doc.to_string()).unwrap();
    let mut op = change("local");
    op["step"] = json!(16);
    op["value"] = json!({"note":{"pitch":45,"slide":true}});
    assert!(proposal(&s, op.clone()).is_ok());
    op["scope"] = json!("shared");
    assert!(proposal(&s, op).is_err());
}

#[test]
fn five_lane_ramp_respects_the_actual_window_and_revision() {
    let a = Score::parse(SONG).unwrap();
    let op = json!({"kind":"automation","first":81,"last":84,"curve":"smooth","target":[1550,0.94,0.45,285,0.93]});
    let review = proposal(&a, op).unwrap();
    let b = review.preview(&a, 66).unwrap();
    let value: Value = serde_json::from_str(&b.json().unwrap()).unwrap();
    assert_eq!(review.range(&a, &b).unwrap(), (80, 85));
    assert_eq!(review.impact(&a).unwrap().unwrap().affected, [82, 83, 84]);
    let end = &value["performance"][83];
    for (key, n) in [
        ("cutoff_hz", 1550.),
        ("resonance", 0.94),
        ("env_mod", 0.45),
        ("decay_ms", 285.),
        ("accent", 0.93),
    ] {
        assert_eq!(end[key].as_f64(), Some(n));
    }
    let before: Value = serde_json::from_str(&a.json().unwrap()).unwrap();
    for i in 0..192 {
        if !(81..=83).contains(&i) {
            assert_eq!(before["performance"][i], value["performance"][i])
        }
    }
    assert_eq!(a.order(), b.order());
    assert_eq!(b.revision(), 67);
    assert!(Window::new(&a, 1, 192).is_err());
    assert!(Window::new(&a, 192, 192).is_ok());
    let mut same = before;
    same["sections"][0]["name"] = json!("Changed");
    assert!(
        review
            .preview(&Score::parse(&same.to_string()).unwrap(), 66)
            .is_err()
    );
}

fn append(h: &mut History, op: &str, action: Action) -> Result<String, acid_pal::history::Error> {
    h.append(Request {
        actor: "listener".into(),
        operation_id: op.into(),
        expected: h.head().into(),
        action,
    })
    .map(|r| h.records()[r.index].id.clone())
}
#[test]
fn unrelated_section_change_and_exact_restore_both_require_a_fresh_proposal() {
    let mut h = History::new([2; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let root = h.head().to_owned();
    let plan = proposal(h.current(), change("shared")).unwrap();
    let id = append(&mut h, "send", Action::Stage { review: plan }).unwrap();
    let original = h.comparison(&id).unwrap();
    assert_eq!(original["impact"]["affected"], json!(USES));
    append(
        &mut h,
        "elsewhere",
        Action::Edit {
            edit: Edit::Section {
                first: 1,
                last: 16,
                name: Some("Sunset".into()),
            },
        },
    )
    .unwrap();
    assert!(
        append(
            &mut h,
            "stale",
            Action::Accept {
                proposal: id.clone()
            }
        )
        .is_err()
    );
    assert_eq!(h.comparison(&id).unwrap(), original);
    append(&mut h, "undo", Action::Restore { target: root }).unwrap();
    let mut copy = History::from_bundle(&h.bundle().unwrap()).unwrap();
    assert_eq!(copy.overview().unwrap()["proposals"][0]["state"], "stale");
    assert!(append(&mut copy, "stale", Action::Accept { proposal: id }).is_err());
    let plan = proposal(copy.current(), change("shared")).unwrap();
    let fresh = append(&mut copy, "resend", Action::Stage { review: plan }).unwrap();
    append(&mut copy, "accept", Action::Accept { proposal: fresh }).unwrap();
    assert_eq!(copy.current().json().unwrap(), original["candidate"]);
}

#[cfg(feature = "arrangement")]
#[test]
fn absolute_window_has_the_same_samples_in_native_and_studio_even_at_a_slide() {
    use acid_pal::studio::chain::Chain;
    let score = Score::parse(SONG).unwrap();
    for (first, last) in [(1, 2), (80, 82), (191, 192)] {
        let w = Window::new(&score, first, last).unwrap();
        let mut a = w.transport(&score).unwrap();
        let mut b = Chain::audition(score.clone(), first, last).unwrap();
        assert_eq!(a.position(), w.start - w.warmup);
        assert_eq!(a.position(), b.position());
        let mut x = [0.; 509];
        let mut y = [0.; 509];
        while a.position() < w.end {
            let n = (w.end - a.position()).min(509) as usize;
            a.fill(&mut x[..n], 1);
            b.fill(&mut y[..n]);
            assert_eq!(a.position(), b.position());
            assert!(
                x[..n]
                    .iter()
                    .zip(&y)
                    .all(|(l, r)| l.to_bits() == r.to_bits() && l.is_finite())
            );
        }
        assert_eq!(b.bar(), last);
    }
}

fn jam() -> Value {
    // Both ends of the slide can be rewritten before validating the phrase.
    json!({"kind":"phrase","first":81,"last":84,"curve":"smooth",
    "target":[1480,0.93,null,300,0.88],
    "edits":[
        {"bar":82,"step":1,"value":{"note":{"pitch":50,"accent":true,"gate":9,"slide":false}}},
        {"bar":81,"step":16,"value":{"note":{"pitch":45,"accent":false,"gate":8,"slide":true}}},
        {"bar":82,"step":10,"value":{"note":{"pitch":50,"accent":true,"gate":10,"slide":false}}}
    ]})
}

#[test]
fn phrase_edits_multiple_uses_and_the_ramp_as_one_local_version() {
    let a = Score::parse(SONG).unwrap();
    let review = proposal(&a, jam()).unwrap();
    let b = review.preview(&a, 66).unwrap();
    let impact = review.impact(&a).unwrap().unwrap();
    assert_eq!(review.range(&a, &b).unwrap(), (80, 85));
    assert_eq!(b.revision(), 67);
    assert_eq!(impact.affected, [81, 82, 83, 84]);
    assert_eq!(impact.phrase.len(), 2);
    assert_eq!(impact.phrase[0].steps, [16]);
    assert_eq!(impact.phrase[1].steps, [1, 10]);
    let mut reversed = jam();
    reversed["edits"].as_array_mut().unwrap().reverse();
    assert_eq!(
        proposal(&a, reversed)
            .unwrap()
            .preview(&a, 66)
            .unwrap()
            .json()
            .unwrap(),
        b.json().unwrap()
    );
    let mut want: Value = serde_json::from_str(&a.json().unwrap()).unwrap();
    let mut got: Value = serde_json::from_str(&b.json().unwrap()).unwrap();
    assert_eq!(&b.order()[80..84], [21, 22, 13, 15]);
    assert_eq!(got["performance"][83]["cutoff_hz"], 1480);
    for i in 80..84 {
        assert_eq!(
            want["performance"][i]["env_mod"],
            got["performance"][i]["env_mod"]
        );
        want["performance"][i] = got["performance"][i].clone();
    }
    got["patterns"].as_array_mut().unwrap().truncate(20);
    want["revision"] = json!(67);
    assert_eq!(got, want);
}

#[test]
fn phrase_rejects_ambiguous_edits_and_broken_seams_before_staging() {
    let score = Score::parse(SONG).unwrap();
    let mut repeat = jam();
    repeat["edits"][1] = repeat["edits"][0].clone();
    assert!(proposal(&score, repeat).is_err());
    let mut invalid = jam();
    invalid["edits"][0]["value"] = json!("rest");
    // Remove ties after the new rest to isolate the slide across bars.
    for step in [2, 3] {
        invalid["edits"]
            .as_array_mut()
            .unwrap()
            .push(json!({"bar":82,"step":step,"value":"rest"}));
    }
    assert!(matches!(
        proposal(&score, invalid.clone()),
        Err(acid_pal::score::Error::Step {
            bar: 81,
            step: 16,
            ..
        })
    ));
    invalid["edits"].as_array_mut().unwrap().remove(1);
    assert!(proposal(&score, invalid).is_ok());
    for (field, v) in [
        ("first", json!(0)),
        ("last", json!(89)),
        ("edits", json!([])),
        ("target", json!([9000, null, null, null, null])),
    ] {
        let mut r = jam();
        r[field] = v;
        assert!(proposal(&score, r).is_err());
    }
    for (field, v) in [("bar", json!(85)), ("step", json!(0)), ("step", json!(17))] {
        let mut r = jam();
        r["edits"][1][field] = v;
        assert!(proposal(&score, r).is_err());
    }
    let mut unchanged = jam();
    unchanged["edits"][1]["value"] = json!("rest");
    assert!(proposal(&score, unchanged).is_err());
    let mut full: Value = serde_json::from_str(SONG).unwrap();
    let p = full["patterns"][0].clone();
    full["patterns"].as_array_mut().unwrap().resize(63, p);
    let s = Score::parse(&full.to_string()).unwrap();
    assert!(proposal(&s, jam()).is_err());
}

#[test]
fn passage_compares_every_repeat_and_keeps_history_exact() {
    let mut h = History::new([9; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let root = h.head().to_owned();
    let review = proposal(h.current(), change("shared")).unwrap();
    let id = append(&mut h, "send", Action::Stage { review }).unwrap();
    let before = h.bundle().unwrap();
    let p = h.passage(&root, &id, Some((97, 99))).unwrap();
    assert_eq!(p["first"], 97);
    assert_eq!(
        p["changes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["bar"].as_u64().unwrap() as usize)
            .collect::<Vec<_>>(),
        USES
    );
    assert!(
        p["changes"][0]["detail"][0]
            .as_str()
            .unwrap()
            .contains("Step 10")
    );
    for r in [(0, 1), (3, 2), (1, 192), (192, 193)] {
        assert!(h.passage(&root, &id, Some(r)).is_err())
    }
    assert_eq!(h.bundle().unwrap(), before);
}

#[test]
fn passage_uses_a_clock_without_rewriting_b() {
    let mut h = History::new([7; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let a = h.head().to_owned();
    let bpm = h.current().bpm();
    let b = append(
        &mut h,
        "tempo",
        Action::Edit {
            edit: Edit::Setup {
                bpm: 151,
                swing: 56,
                wave: acid_pal::score::Wave::Saw,
            },
        },
    )
    .unwrap();
    let pair = h.passage(&a, &b, None).unwrap();
    let synced = Score::parse(pair["candidate"].as_str().unwrap()).unwrap();
    assert_eq!(synced.bpm(), bpm);
    assert_eq!(synced.swing(), 56);
    assert_eq!(h.current().bpm(), 151);
    assert!(pair["global"][0].as_str().unwrap().contains("151 BPM"));
    assert!(h.passage(&a, &a, None).is_err());
    assert!(h.passage(&a, "missing", None).is_err());
}

#[test]
fn passage_resolves_checkpoints_and_describes_the_five_dials() {
    let mut h = History::new([8; 16], Source::file(SONG.into()).unwrap()).unwrap();
    append(
        &mut h,
        "mark",
        Action::Checkpoint {
            name: "Original".into(),
        },
    )
    .unwrap();
    let lift = append(
        &mut h,
        "lift",
        Action::Edit {
            edit: Edit::Automate {
                first: 81,
                last: 84,
                target: [580., 0.84, 0.59, 430., 0.70].map(Some),
                curve: Default::default(),
            },
        },
    )
    .unwrap();
    let pair = h.passage("Original", &lift, None).unwrap();
    assert_eq!(pair["first"], 81);
    assert_eq!(pair["last"], 83);
    assert_eq!(pair["changes"][0]["bar"], 82);
    let at_end = &pair["changes"][2];
    assert_eq!(at_end["bar"], 84);
    let details = at_end["detail"].as_array().unwrap();
    for (name, value) in [
        ("Cutoff Hz", "580"),
        ("Resonance", "84.0%"),
        ("Env mod", "59.0%"),
        ("Decay ms", "430"),
        ("Accent", "70.0%"),
    ] {
        assert!(details.iter().any(|d| {
            d.as_str()
                .is_some_and(|s| s.starts_with(name) && s.ends_with(value))
        }));
    }
}

#[test]
fn pick_provenance_is_checked_before_staging() {
    let mut h = History::new([11; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let base = h.head().to_string();
    let review = proposal(h.current(), change("shared")).unwrap();
    let id = append(&mut h, "send", Action::Stage { review }).unwrap();
    let saved = h.bundle().unwrap();
    for (first, last) in [(0, 1), (1, 9), (3, 2), (192, 193)] {
        assert!(h.pick(first, last, &id, &base, [true; 5]).is_err());
    }
    let same = h.pick(81, 82, &base, &base, [true; 5]).unwrap();
    assert!(proposal(h.current(), serde_json::to_value(same).unwrap()).is_err());
    let mut pick = serde_json::to_value(h.pick(81, 82, &id, &base, [false; 5]).unwrap()).unwrap();
    pick["notes"] = json!(base);
    let review = proposal(h.current(), pick).unwrap();
    assert!(append(&mut h, "false-source", Action::Stage { review }).is_err());
    assert_eq!(h.bundle().unwrap(), saved);
}

#[test]
fn memory_preserves_conflicts_and_filters_reviewers_without_writing() {
    let mut h = History::new([13; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let r = proposal(h.current(), change("shared")).unwrap();
    let id = append(&mut h, "first", Action::Stage { review: r.clone() }).unwrap();
    assert!(h.memory(81, 84, None).unwrap().examples.is_empty());
    append(&mut h, "decline", Action::Reject { proposal: id }).unwrap();
    let id = append(&mut h, "second", Action::Stage { review: r }).unwrap();
    h.append(Request {
        actor: "guest".into(),
        operation_id: "keep".into(),
        expected: h.head().into(),
        action: Action::Accept { proposal: id },
    })
    .unwrap();
    let saved = h.bundle().unwrap();
    let m = h.memory(81, 84, None).unwrap();
    assert_eq!(m.examples.len(), 2);
    assert_eq!(m.examples[0].bars, [81, 82, 83]);
    let n = &m.counts["accented_notes_up"];
    assert_eq!((n.accepted, n.rejected), (1, 1));
    let solo = h.memory(97, 99, Some("listener")).unwrap();
    assert_eq!(solo.examples.len(), 1);
    assert_eq!(solo.examples[0].outcome, "rejected");
    assert_eq!(solo.examples[0].bars, [97, 99]);
    assert!(h.memory(1, 4, None).unwrap().examples.is_empty());
    assert!(h.memory(1, 9, None).is_err());
    let replay = History::from_bundle(&saved).unwrap();
    assert_eq!(
        serde_json::to_value(m).unwrap(),
        serde_json::to_value(replay.memory(81, 84, None).unwrap()).unwrap()
    );
    assert_eq!(saved, h.bundle().unwrap());
}

fn arc() -> Value {
    let mut p: Value = serde_json::from_str(include_str!(
        "../compositions/ap-001/the-harmonica.arc.json"
    ))
    .unwrap();
    let mut plan = p["plan"].take();
    plan.as_object_mut().unwrap().remove("operation_id");
    plan.as_object_mut().unwrap().remove("note");
    plan["kind"] = json!("arrange");
    plan["first"] = p["first"].take();
    plan["last"] = p["last"].take();
    plan
}

#[test]
fn arc_is_one_local_revision_across_distant_sections() {
    let a = Score::parse(SONG).unwrap();
    let r = proposal(&a, arc()).unwrap();
    let b = r.preview(&a, a.revision()).unwrap();
    assert_eq!(b.revision(), a.revision() + 1);
    assert_eq!(a.sections(), b.sections());
    assert_eq!(r.range(&a, &b).unwrap(), (92, 97));
    let impact = r.impact(&a).unwrap().unwrap();
    assert_eq!(impact.scenes.len(), 4);
    assert!(impact.affected.contains(&164));
    let (x, y): (Value, Value) = (
        serde_json::from_str(SONG).unwrap(),
        serde_json::from_str(&b.json().unwrap()).unwrap(),
    );
    for i in 0..192 {
        if !(49..=52).contains(&(i + 1))
            && !(93..=100).contains(&(i + 1))
            && !(161..=164).contains(&(i + 1))
        {
            assert_eq!(x["performance"][i], y["performance"][i]);
        }
    }
    assert_eq!(y["performance"][95]["cutoff_hz"], 1760);
    let steps = |bar: usize| y["patterns"][b.order()[bar - 1] - 1]["steps"].clone();
    assert_eq!(steps(96)[15]["note"]["slide"], true);
    assert_ne!(
        steps(96)[15]["note"]["pitch"],
        steps(97)[0]["note"]["pitch"]
    );
    assert_eq!(steps(97)[0]["note"]["accent"], true);
    assert_eq!(steps(49)[1], "tie");
    assert_eq!(steps(49)[8], "rest");
    assert_eq!(steps(161), steps(81));
    assert_eq!(b.order()[48], b.order()[49]);
    assert_eq!(
        r.preview(&a, a.revision()).unwrap().json().unwrap(),
        b.json().unwrap()
    );
    for (path, value) in [
        ("/motif", 192),
        ("/length", 0),
        ("/first", 92),
        ("/scenes/2/first", 96),
        ("/scenes/3/last", 193),
        ("/scenes/0/first", 1),
    ] {
        let mut bad = arc();
        *bad.pointer_mut(path).unwrap() = json!(value);
        assert!(proposal(&a, bad).is_err(), "{path}");
    }
}

#[test]
fn live_handoff_is_read_only_and_pinned_to_the_exact_journal() {
    let source = History::new([21; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let original = source.bundle().unwrap();
    let mut next = History::from_bundle(&original).unwrap();
    let review = proposal(next.current(), jam()).unwrap();
    let id = append(&mut next, "send", Action::Stage { review }).unwrap();
    let bytes = next.bundle().unwrap();
    let slots = source.answers(Some(&bytes)).unwrap();
    assert_eq!(slots, next.answers(None).unwrap());
    assert_eq!(slots[0]["id"], id);
    assert_eq!(slots[0]["packet"].as_array().unwrap().len(), 64);
    assert_eq!(slots[0]["packet"][15], 45 + 8 * 256 + 8192);
    assert!(next.answers(Some(&bytes)).is_err());
    let unrelated = History::new([22; 16], Source::file(SONG.into()).unwrap()).unwrap();
    assert!(unrelated.answers(Some(&bytes)).is_err());
    append(&mut next, "reject", Action::Reject { proposal: id }).unwrap();
    assert!(source.answers(Some(&next.bundle().unwrap())).is_err());
    assert!(next.answers(None).unwrap().is_empty());
    assert_eq!(source.bundle().unwrap(), original);
}

#[test]
fn repertoire_follows_transposed_hooks_and_retains_old_decisions_after_restart() {
    let mut h = History::new([27; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let steps = h.current().patterns()[12].steps;
    let hook = |bar, transpose: u8, flip: bool| {
        let mut copy = steps;
        for cell in &mut copy {
            if let acid_pal::score::Step::Note { pitch, accent, .. } = cell {
                *pitch += transpose;
                if flip {
                    *accent = !*accent;
                }
            }
        }
        json!({"kind":"pattern","scope":"local","bar":bar,"steps":copy})
    };
    let mut first = String::new();
    for (n, (bar, offset, flip)) in [(81, 1, false), (82, 6, false), (83, 1, true)]
        .into_iter()
        .enumerate()
    {
        let review = proposal(h.current(), hook(bar, offset, flip)).unwrap();
        let id = append(&mut h, &format!("stage{n}"), Action::Stage { review }).unwrap();
        let vote = append(
            &mut h,
            &format!("accept{n}"),
            Action::Accept { proposal: id },
        )
        .unwrap();
        if n == 0 {
            first = vote;
        }
    }
    let edit = change("local");
    for i in 0..17 {
        let review = proposal(h.current(), edit.clone()).unwrap();
        let id = append(&mut h, &format!("send{i}"), Action::Stage { review }).unwrap();
        append(
            &mut h,
            &format!("decline{i}"),
            Action::Reject { proposal: id },
        )
        .unwrap();
    }
    let saved = h.bundle().unwrap();
    let reopened = History::from_bundle(&saved).unwrap();
    let recent = reopened.memory(82, 82, None).unwrap();
    assert!(recent.truncated && recent.examples.is_empty());
    let archive = reopened.repertoire(82, 82, None).unwrap();
    assert_eq!(archive.decisions, 20);
    assert_eq!(archive.motifs.len(), 2);
    assert_eq!(archive.motifs[0].accepted, 2);
    // Seven unedited uses still carry the same contour in the original key.
    assert_eq!(
        archive.motifs[0].current_bars,
        [82, 81, 85, 86, 89, 90, 93, 97]
    );
    assert!(archive.motifs[0].occurrences >= 9);
    assert_eq!(archive.motifs[1].current_bars, [83]);
    assert_eq!(archive.rejected.len(), 4);
    assert!(archive.truncated);
    let query = serde_json::from_value(hook(82, 3, false)).unwrap();
    let evidence = reopened.inspiration(&first, 82, 82, &query).unwrap();
    assert_eq!(evidence.basis, "motif");
    assert_eq!(evidence.bars, [81]);
    assert!(reopened.inspiration(&first, 83, 83, &query).is_err());
    assert_eq!(
        reopened
            .repertoire(82, 82, Some("someone-else"))
            .unwrap()
            .decisions,
        0
    );
    assert_eq!(saved, reopened.bundle().unwrap());
}

#[test]
fn accepted_scene_maps_survive_restore_and_rejected_arcs_are_separate() {
    let mut h = History::new([28; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let target = h.head().to_string();
    let r = proposal(h.current(), arc()).unwrap();
    let id = append(&mut h, "send", Action::Stage { review: r.clone() }).unwrap();
    append(&mut h, "no", Action::Reject { proposal: id }).unwrap();
    let again = append(&mut h, "again", Action::Stage { review: r.clone() }).unwrap();
    let vote = append(&mut h, "yes", Action::Accept { proposal: again }).unwrap();
    append(&mut h, "back", Action::Restore { target }).unwrap();
    let id = append(&mut h, "repeat", Action::Stage { review: r }).unwrap();
    let archive = h.repertoire(1, 2, None).unwrap();
    assert_eq!(archive.arrangements.len(), 1);
    assert_eq!(archive.arrangements[0].source.decision, vote);
    assert_eq!(archive.arrangements[0].scenes.len(), 4);
    assert_eq!(archive.rejected.len(), 1);
    assert!(
        archive
            .motifs
            .iter()
            .all(|m| m.accepted == 1 && m.rejected == 1)
    );
    let prior = h.prior_results(&id, None).unwrap();
    assert_eq!(
        prior.iter().map(|r| r.outcome).collect::<Vec<_>>(),
        ["accepted", "rejected"]
    );
    let mut moved = arc();
    for scene in moved["scenes"].as_array_mut().unwrap() {
        for key in ["first", "last"] {
            scene[key] = json!(scene[key].as_u64().unwrap() - 40);
        }
    }
    assert_eq!(
        h.inspiration(&vote, 53, 56, &serde_json::from_value(moved).unwrap())
            .unwrap()
            .basis,
        "scene_order"
    );
}

#[test]
fn repeat_check_ignores_position_but_distinguishes_a_new_dial_point() {
    let mut raw: Value = serde_json::from_str(SONG).unwrap();
    raw["performance"][81] = raw["performance"][80].clone();
    raw["performance"][82] = raw["performance"][80].clone();
    raw["performance"][82]["cutoff_hz"] = json!(5560);
    let mut h = History::new([29; 16], Source::file(raw.to_string()).unwrap()).unwrap();
    let review = proposal(h.current(), change("local")).unwrap();
    let id = append(&mut h, "send", Action::Stage { review }).unwrap();
    append(&mut h, "vote", Action::Reject { proposal: id }).unwrap();
    for bar in [82, 83] {
        let mut op = change("local");
        op["bar"] = json!(bar);
        let mut r: Value = serde_json::to_value(proposal(h.current(), op).unwrap()).unwrap();
        r["recipe"]["operation_id"] = json!(format!("move{bar}"));
        let review = serde_json::from_value(r).unwrap();
        let id = append(&mut h, &format!("stage{bar}"), Action::Stage { review }).unwrap();
        assert_eq!(
            h.prior_results(&id, None).unwrap().len(),
            usize::from(bar == 82)
        );
    }
}

#[test]
fn scene_merge_replays_exact_sources_and_keeps_gaps_and_votes() {
    use acid_pal::score::proposal::SceneRef;
    let mut h = History::new([23; 16], Source::file(SONG.into()).unwrap()).unwrap();
    let root = h.initial().to_owned();
    let mut stage = |name: &str, motif, cutoff| {
        let mut a = arc();
        a["motif"] = json!(motif);
        a["scenes"][1]["target"][0] = json!(cutoff);
        let review = h
            .current()
            .propose_song(
                "editor",
                SongRecipe {
                    expected: h.current().revision(),
                    operation_id: name.into(),
                    note: "Two approaches".into(),
                    change: serde_json::from_value(a).unwrap(),
                },
            )
            .unwrap();
        append(&mut h, name, Action::Stage { review }).unwrap()
    };
    let a = stage("First", 81, 800);
    let b = stage("Second", 85, 2000);
    let source = |id: &String, first| SceneRef {
        proposal: id.clone(),
        first,
    };
    let picks = [source(&a, 49), source(&b, 93), source(&a, 97)];
    let before = h.bundle().unwrap();
    for bad in [
        vec![source(&a, 49), source(&a, 93)],
        vec![source(&a, 49), source(&b, 94)],
        vec![source(&b, 93), source(&a, 49)],
        vec![source(&b, 93), source(&a, 93)],
        vec![source(&a, 49), source(&root, 93)],
    ] {
        assert!(h.splice(93, 96, &bad).is_err());
    }
    assert!(h.splice(93, 95, &picks).is_err());
    let recipe = serde_json::to_value(h.splice(93, 96, &picks).unwrap()).unwrap();
    let mut forged = recipe.clone();
    forged["scenes"][1]["target"][0] = json!(600);
    let review = proposal(h.current(), forged).unwrap();
    assert!(append(&mut h, "invalid", Action::Stage { review }).is_err());
    let mut broken = recipe.clone();
    broken["steps"][8][0] = json!("rest");
    assert!(proposal(h.current(), broken).is_err());
    assert_eq!(before, h.bundle().unwrap());
    let review = proposal(h.current(), recipe).unwrap();
    let id = append(&mut h, "merge", Action::Stage { review }).unwrap();
    let mut h = History::from_bundle(&h.bundle().unwrap()).unwrap();
    assert_eq!(h.head(), root);
    let merged = h.candidate(&id).unwrap();
    let left = h.candidate(&a).unwrap();
    let right = h.candidate(&b).unwrap();
    for i in 0..192 {
        let reference = match i + 1 {
            49..=52 | 97..=100 => &left,
            93..=96 => &right,
            _ => h.current(),
        };
        assert_eq!(
            merged.patterns()[merged.order()[i] - 1].steps,
            reference.patterns()[reference.order()[i] - 1].steps
        );
        assert_eq!(
            serde_json::to_value(merged.phrase(i + 1, i + 1, None).unwrap()).unwrap()["points"],
            serde_json::to_value(reference.phrase(i + 1, i + 1, None).unwrap()).unwrap()["points"]
        );
    }
    append(&mut h, "reject", Action::Reject { proposal: b }).unwrap();
    assert!(h.splice(93, 96, &picks).is_err());
    append(&mut h, "select", Action::Accept { proposal: id }).unwrap();
    assert_eq!(h.current().json().unwrap(), merged.json().unwrap());
    append(&mut h, "restore", Action::Restore { target: root }).unwrap();
    assert_eq!(
        h.current().json().unwrap(),
        Score::parse(SONG).unwrap().json().unwrap()
    );
    assert!(h.splice(93, 96, &picks).is_err());
    History::from_bundle(&h.bundle().unwrap()).unwrap();
}
