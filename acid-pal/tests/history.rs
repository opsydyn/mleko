use acid_pal::{
    clock::Plan,
    history::{Action, Error, History, Request, Source},
    midi::Route,
    score::{
        Edit, Score, Wave,
        proposal::{Contour, Recipe},
    },
};
use serde_json::{Value, json};

const SONG: &str = include_str!("../compositions/ap-001/the-harmonica.json");

fn song() -> History {
    History::new([1; 16], Source::file(SONG.into()).unwrap()).unwrap()
}

fn reopen(h: &History) -> History {
    let json = serde_json::to_string(h.root()).unwrap();
    let mut rebuilt = History::open(serde_json::from_str(&json).unwrap()).unwrap();
    for record in h.records() {
        let bytes = serde_json::to_vec(record).unwrap();
        rebuilt
            .replay(serde_json::from_slice(&bytes).unwrap())
            .unwrap();
    }
    assert_eq!(rebuilt.head(), h.head());
    assert_eq!(
        rebuilt.current().json().unwrap(),
        h.current().json().unwrap()
    );
    rebuilt
}

fn request(h: &History, op: &str, action: Action) -> Request {
    Request {
        expected: h.head().to_owned(),
        actor: "listener".into(),
        operation_id: op.into(),
        action,
    }
}

fn save(h: &mut History, op: &str, action: Action) -> String {
    let receipt = h.append(request(h, op, action)).unwrap();
    assert!(!receipt.retry);
    h.records()[receipt.index].id.clone()
}

fn proposal(h: &History, id: &str) -> Action {
    Action::Stage {
        review: h
            .current()
            .propose(
                "director",
                Recipe {
                    expected: h.current().revision(),
                    first: 97,
                    later: false,
                    contour: Contour::Retreat,
                    seed: 303,
                    operation_id: id.into(),
                    note: "Let Signals arrive early.".into(),
                },
            )
            .unwrap(),
    }
}

fn tempo(bpm: u16) -> Action {
    Action::Edit {
        edit: Edit::Setup {
            bpm,
            swing: 52,
            wave: Wave::Saw,
        },
    }
}

#[test]
fn full_song_checkpoint_decision_and_restore_preserve_events_and_midi() {
    let mut h = song();
    let original = h.current().clone();
    let initial = h.head().to_owned();
    // Independently encoded v1 fixture. A serializer change must not strand old journals.
    assert_eq!(
        initial,
        "f88ec7ecaa44e6a4a963d3f92b1709de8d661d9f52c7133f8132b8471bd9224d"
    );
    let checkpoint = save(
        &mut h,
        "mark",
        Action::Checkpoint {
            name: "before".into(),
        },
    );
    assert_eq!(
        checkpoint,
        "349e418aa0e0ec941178b1abb1fd73dde62227060b534f83d40a81c8683bc587"
    );
    let stage = proposal(&h, "swap");
    let id = save(&mut h, "review", stage);
    assert_eq!(h.head(), initial);
    let mut h = reopen(&h);
    let candidate = h.candidate(&id).unwrap().json().unwrap();
    assert_ne!(candidate, original.json().unwrap());
    assert!(h.decision(&id).is_none());
    let accept = request(
        &h,
        "keep",
        Action::Accept {
            proposal: id.clone(),
        },
    );
    h.append(accept.clone()).unwrap();
    let approved = h.head().to_owned();
    assert_eq!(h.current().json().unwrap(), candidate);
    let mut h = reopen(&h);
    let (stage, packet) = h.proposal(&id).unwrap();
    assert_eq!(packet.actor(), "director");
    assert_eq!(packet.seed(), Some(303));
    assert_eq!(packet.operation_id(), "swap");
    let decision = h.decision(&id).unwrap();
    assert_eq!(decision.request.actor, "listener");
    assert_eq!(decision.request.expected, initial);
    assert_eq!(decision.previous, stage.id);
    assert_eq!(decision.result, stage.result);
    assert_eq!(decision.id, approved);
    let restored = save(
        &mut h,
        "return",
        Action::Restore {
            target: "before".into(),
        },
    );
    assert_ne!(initial, restored);
    assert_ne!(approved, restored);
    let mut h = reopen(&h);
    assert!(h.append(accept).unwrap().retry);
    assert_eq!(h.records().len(), 4);
    assert_eq!(h.head(), restored);
    assert_eq!(h.score(&approved).unwrap().json().unwrap(), candidate);
    assert_eq!(h.current().json().unwrap(), original.json().unwrap());
    let events = |s: &Score| {
        Plan::new(s, 1, 48000)
            .unwrap()
            .with_evolution_voice()
            .events()
            .to_vec()
    };
    let midi = |s: &Score| {
        Route::new("generic", Some(1), None, false)
            .unwrap()
            .score_smf(s, 1)
            .unwrap()
    };
    assert_eq!(events(h.current()), events(&original));
    assert_eq!(midi(h.current()), midi(&original));
    assert_ne!(events(h.score(&approved).unwrap()), events(&original));
}

#[test]
fn reject_and_retry_are_durable_and_do_not_move_the_song() {
    let mut h = song();
    let initial = h.head().to_owned();
    let stage = proposal(&h, "swap");
    let id = save(&mut h, "show", stage.clone());
    assert!(h.append(request(&h, "different", stage)).is_err());
    let reject = request(
        &h,
        "pass",
        Action::Reject {
            proposal: id.clone(),
        },
    );
    h.append(reject.clone()).unwrap();
    let mut h = reopen(&h);
    assert!(h.append(reject.clone()).unwrap().retry);
    assert_eq!(h.head(), initial);
    assert_eq!(h.records().len(), 2);
    assert!(matches!(
        h.decision(&id).unwrap().request.action,
        Action::Reject { .. }
    ));
    assert!(matches!(
        h.append(Request {
            action: tempo(145),
            ..reject
        }),
        Err(Error::Retry)
    ));
    assert!(
        h.append(request(&h, "later", Action::Accept { proposal: id }))
            .is_err()
    );
    assert_eq!(h.records().len(), 2);
    assert_eq!(h.head(), initial);
}

#[test]
fn divergent_revision_67_and_exact_restores_never_reuse_an_old_approval() {
    let mut a = song();
    let mut b = reopen(&a);
    save(&mut a, "tempo", tempo(143));
    save(&mut b, "tempo", tempo(141));
    assert_eq!(a.current().revision(), 67);
    assert_eq!(b.current().revision(), 67);
    assert_ne!(a.head(), b.head());
    assert!(matches!(
        b.append(request(&a, "other", tempo(144))),
        Err(Error::Stale(_))
    ));
    let stage = proposal(&a, "change");
    assert!(b.append(request(&b, "test", stage.clone())).is_err());
    let old = a.head().to_owned();
    let id = save(&mut a, "stage", stage);
    save(&mut a, "shift", tempo(144));
    save(
        &mut a,
        "undo",
        Action::Restore {
            target: old.clone(),
        },
    );
    assert_eq!(
        a.current().json().unwrap(),
        a.score(&old).unwrap().json().unwrap()
    );
    assert_ne!(a.head(), old);
    assert!(
        a.append(request(&a, "late", Action::Accept { proposal: id }))
            .is_err()
    );
    assert_eq!(a.records().len(), 4);
}

#[test]
fn bad_records_fail_before_changing_the_live_view() {
    let mut h = song();
    let mut target = reopen(&h);
    save(&mut h, "setup", tempo(143));
    let bytes = serde_json::to_value(&h.records()[0]).unwrap();
    for path in [
        "/id",
        "/previous",
        "/result",
        "/request/actor",
        "/request/operation_id",
    ] {
        let mut bad = bytes.clone();
        *bad.pointer_mut(path).unwrap() = json!("changed");
        assert!(target.replay(serde_json::from_value(bad).unwrap()).is_err());
        assert_eq!(target.head(), target.initial());
        assert!(target.records().is_empty());
    }
    target
        .replay(serde_json::from_value(bytes.clone()).unwrap())
        .unwrap();
    assert!(
        target
            .replay(serde_json::from_value(bytes).unwrap())
            .is_err()
    );
    assert_eq!(target.records().len(), 1);
    let mut root = serde_json::to_value(h.root()).unwrap();
    root["project"] = json!("ffeeddccbbaa99887766554433221100");
    assert!(History::open(serde_json::from_value(root).unwrap()).is_err());
}

#[test]
fn locked_scores_invalid_edits_and_embedded_approval_cannot_change_music() {
    let mut h = song();
    let Action::Stage { review } = proposal(&h, "review") else {
        unreachable!()
    };
    let bypass = Action::Edit {
        edit: Edit::Approve {
            review: serde_json::to_string(&review).unwrap(),
        },
    };
    assert!(h.append(request(&h, "invalid", bypass)).is_err());
    assert!(h.append(request(&h, "invalid", tempo(400))).is_err());
    assert!(h.records().is_empty());
    let mut doc: Value = serde_json::from_str(SONG).unwrap();
    doc["locked"] = json!(true);
    let mut locked = History::new([1; 16], Source::file(doc.to_string()).unwrap()).unwrap();
    for action in [
        tempo(130),
        Action::Stage { review },
        Action::Restore {
            target: locked.initial().into(),
        },
    ] {
        assert!(locked.append(request(&locked, "change", action)).is_err());
    }
    assert_eq!(locked.head(), locked.initial());
    assert!(locked.records().is_empty());
}

fn chain(score: &str) -> Value {
    json!({"format":"acid-pal/chain-project/1","name":"Song", "score":score,
    "take":null,"alternate":null,"phrase":null,"review":null,"sideB":false,
    "bar":1,"first":1,"last":8,"step":1,"lane":0,"seed":303,"pattern":1,
    "held":[null,0.84,null,null,0],"curve":"ease_in","eco":false,"small":true})
}

#[test]
fn chain_import_preserves_exact_bytes_large_revisions_and_pending_review_without_deciding() {
    let large = SONG.replace("\"revision\": 66", "\"revision\": 9007199254740993");
    let mut p = chain(&large);
    let mut h = History::new([2; 16], Source::file(p.to_string()).unwrap()).unwrap();
    assert_eq!(h.current().revision(), 9007199254740993);
    let Action::Stage { review } = proposal(&h, "pending") else {
        unreachable!()
    };
    p["review"] = json!(serde_json::to_string(&review).unwrap());
    let snapshot = serde_json::to_string_pretty(&p).unwrap();
    let capture = save(
        &mut h,
        "session",
        Action::Capture {
            document: snapshot.clone(),
        },
    );
    save(&mut h, "setup", tempo(149));
    assert!(h.chain(h.head()).is_err());
    assert!(
        h.append(request(
            &h,
            "mismatch",
            Action::Capture {
                document: snapshot.clone()
            }
        ))
        .is_err()
    );
    save(&mut h, "return", Action::Restore { target: capture });
    let h = reopen(&h);
    assert_eq!(h.chain(h.head()).unwrap(), snapshot);
    assert_eq!(h.current().revision(), 9007199254740993);
    assert_eq!(h.records().len(), 3);
    for (field, value) in [
        ("held", json!([null, 2, null, null, null])),
        ("sideB", json!(true)),
        ("last", json!(193)),
        ("review", json!("bad")),
        ("phrase", json!("{}")),
    ] {
        let mut bad = p.clone();
        bad[field] = value;
        assert!(History::new([2; 16], Source::file(bad.to_string()).unwrap()).is_err());
    }
}

#[cfg(feature = "session")]
#[test]
fn a_chain_take_pair_is_validated_and_reopens_exactly() {
    let mut p = chain(SONG);
    let mut take = json!({"format":"acid-pal/studio-take/1", "score":serde_json::from_str::<Value>(SONG).unwrap(),
        "rate":48000, "wave":"saw","stop_frame":1234,"moves":[]});
    p["take"] = json!(take.to_string());
    take["moves"] = json!([{"frame":8,"index":0,"value":875.0}]);
    p["alternate"] = json!(take.to_string());
    p["sideB"] = json!(true);
    let h = History::new([2; 16], Source::file(p.to_string()).unwrap()).unwrap();
    let h = reopen(&h);
    assert!(h.records().is_empty());
    assert_eq!(h.chain(h.head()).unwrap(), p.to_string());
    for (field, val) in [
        ("wave", json!("square")),
        ("rate", json!(44100)),
        ("stop_frame", json!(1235)),
        ("moves", json!([{"frame":5000,"index":1,"value":0.5}])),
    ] {
        let mut bad = take.clone();
        bad[field] = val;
        p["alternate"] = json!(bad.to_string());
        assert!(History::new([2; 16], Source::file(p.to_string()).unwrap()).is_err());
    }
}

#[test]
fn bundle_replay_preserves_all_decisions_fingerprints_and_stale_reviews() {
    use acid_pal::history::Audition;
    let mut h = song();
    let mut ids = Vec::new();
    for op in ["first", "second", "third"] {
        let stage = proposal(&h, op);
        ids.push(save(&mut h, op, stage));
    }
    let initial = h.head().to_string();
    let plan = Plan::new(h.current(), 1, 48000).unwrap();
    // The full song is 192 bars, audition edges at bars 81 and 121.
    let boundary = |bars: u64| (bars * 48000 * 240 + 71) / 142;
    assert_eq!(plan.frames(), boundary(192));
    let render = Audition {
        format: "evolution-mono-f32le/1".into(),
        rate: 48000,
        frames: boundary(120) - boundary(80),
        first: 81,
        last: 120,
        edge_frames: 96,
        crossfade_ms: 8,
        a: "a".repeat(64),
        b: "b".repeat(64),
    };
    let audition = |render| Action::Audition {
        proposal: ids[0].clone(),
        render,
    };
    for bad in [
        Audition {
            frames: 1,
            ..render.clone()
        },
        Audition {
            a: "a".into(),
            ..render.clone()
        },
        Audition {
            first: 82,
            ..render.clone()
        },
    ] {
        assert!(h.append(request(&h, "hear", audition(bad))).is_err());
    }
    save(&mut h, "hear", audition(render.clone()));
    let changed = Audition {
        a: "b".repeat(64),
        ..render.clone()
    };
    assert!(h.append(request(&h, "replace", audition(changed))).is_err());
    assert_eq!(h.render_for(&ids[0]), Some(&render));
    save(
        &mut h,
        "skip",
        Action::Reject {
            proposal: ids[1].clone(),
        },
    );
    assert_eq!(h.head(), initial);
    save(
        &mut h,
        "keep",
        Action::Accept {
            proposal: ids[0].clone(),
        },
    );
    let bundle = h.bundle().unwrap();
    let copy = History::from_bundle(&bundle).unwrap();
    assert_eq!(copy.bundle().unwrap(), bundle);
    let list = copy.overview().unwrap();
    assert_eq!(list["proposals"][0]["state"], "accepted");
    assert_eq!(list["proposals"][1]["state"], "rejected");
    assert_eq!(list["proposals"][2]["state"], "stale");
    let pair = copy.comparison(&ids[0]).unwrap();
    assert_eq!(pair["before"], "Mirage → Signals");
    assert_eq!(pair["after"], "Signals → Mirage");
    assert_eq!(pair["render"], json!(render));
    assert_eq!(pair["candidate"], copy.current().json().unwrap());
    assert_eq!(pair["base"], copy.score(&initial).unwrap().json().unwrap());
    let mut bad: Value = serde_json::from_slice(&bundle).unwrap();
    bad["changes"].as_array_mut().unwrap().pop();
    assert!(History::from_bundle(&serde_json::to_vec(&bad).unwrap()).is_err());
}

#[test]
fn only_an_identical_rejected_plan_can_be_reconsidered_on_the_same_base() {
    let mut h = song();
    let review = proposal(&h, "idea");
    let id = save(&mut h, "one", review.clone());
    save(
        &mut h,
        "two",
        Action::Reject {
            proposal: id.clone(),
        },
    );
    let mut changed = serde_json::to_value(&review).unwrap();
    changed["review"]["recipe"]["note"] = json!("Changed recipe");
    assert!(
        h.append(request(
            &h,
            "three",
            serde_json::from_value(changed).unwrap()
        ))
        .is_err()
    );
    let new_id = save(&mut h, "four", review);
    assert_ne!(id, new_id);
    let copy = History::from_bundle(&h.bundle().unwrap()).unwrap();
    assert!(copy.decision(&id).is_some());
    assert!(copy.decision(&new_id).is_none());
}

#[cfg(feature = "arrangement")]
#[test]
fn performed_passage_survives_history_and_replays_across_block_sizes() {
    use acid_pal::{
        score::Step,
        studio::{Take, chain::Chain},
    };
    let mut h = song();
    let base = h.current().clone();
    let mut live = Chain::new(base.clone(), base.wave(), 48000, true).unwrap();
    let mut phrase = [Step::Rest; 16];
    phrase[0] = Step::Note {
        pitch: 48,
        accent: true,
        slide: true,
        gate: 6,
    };
    phrase[1] = Step::Note {
        pitch: 41,
        accent: false,
        slide: false,
        gate: 6,
    };
    let mut unused = phrase;
    unused[3] = phrase[1];
    live.answer(1, &[phrase, phrase]).unwrap();
    live.answer(2, &[unused]).unwrap();
    let mut heard = vec![];
    while live.bar() < 4 {
        let mut block = [0.; 256];
        live.fill(&mut block);
        heard.extend(block);
        if heard.len() == 512 {
            live.set([Some(700.), Some(0.7), None, None, None]).unwrap()
        }
        if heard.len() == 105472 {
            live.set([Some(420.), None, None, None, None]).unwrap()
        }
    }
    live.cancel();
    live.stop();
    while !live.finished() {
        let mut block = [0.; 512];
        live.fill(&mut block);
        heard.extend(block)
    }
    let raw = live.take().unwrap().json().unwrap();
    let take = Take::parse(&raw).unwrap();
    let n = base.patterns().len();
    assert_eq!(take.score().patterns().len(), n + 1);
    assert_eq!(&take.score().order()[1..3], &[n + 1, n + 1]);
    let mut replay = Chain::replay(&take, 48000).unwrap();
    let mut actual = vec![0.; take.frames() as usize];
    for block in actual.chunks_mut(509) {
        replay.fill(block)
    }
    assert!(
        actual
            .iter()
            .zip(&heard)
            .all(|(a, b)| a.to_bits() == b.to_bits())
    );
    let mut doc = chain(&base.json().unwrap());
    let mut forged: Value = serde_json::from_str(&raw).unwrap();
    forged["score"]["patterns"][0]["cutoff_hz"] = json!(5999);
    doc["take"] = forged.to_string().into();
    assert!(
        h.append(request(
            &h,
            "foreign",
            Action::Capture {
                document: doc.to_string()
            }
        ))
        .is_err()
    );
    doc["take"] = raw.clone().into();
    let id = save(
        &mut h,
        "session",
        Action::Capture {
            document: doc.to_string(),
        },
    );
    assert!(
        h.append(request(
            &h,
            "partial",
            Action::Promote { first: 2, last: 4 }
        ))
        .is_err()
    );
    save(&mut h, "promote", Action::Promote { first: 2, last: 2 });
    let rebuilt = reopen(&h);
    let version = rebuilt.current();
    assert_eq!(version.revision(), base.revision() + 1);
    assert_eq!(version.patterns()[n].steps, phrase);
    let mut expected = base.order();
    expected[1] = n + 1;
    assert_eq!(expected, version.order());
    let promoted: Value = serde_json::from_str(&version.json().unwrap()).unwrap();
    let original: Value = serde_json::from_str(&base.json().unwrap()).unwrap();
    assert_eq!(promoted["performance"][1]["cutoff_hz"], 700);
    for i in 0..base.bars() {
        if i != 1 {
            assert_eq!(promoted["performance"][i], original["performance"][i]);
        }
    }
    assert_eq!(
        serde_json::from_str::<Value>(rebuilt.chain(&id).unwrap()).unwrap()["take"],
        raw
    );
}

#[test]
fn personality_plays_only_the_selected_phrase_across_ap001() {
    use acid_pal::history::personality::Personality::*;
    let book = song();
    let base = book.current();
    for style in [Hypnotic, Industrial, Psychedelic, PeakTime] {
        for first in (1..=192).step_by(8) {
            let last = first + 7;
            let (review, draft) = style.draft(&book, "studio", first, last, None).unwrap();
            let candidate = review.preview(base, base.revision()).unwrap();
            assert_ne!(candidate.order(), base.order());
            assert_eq!(candidate.bpm(), base.bpm());
            assert_eq!(candidate.swing(), base.swing());
            let before = serde_json::from_str::<Value>(&base.json().unwrap()).unwrap();
            let after = serde_json::from_str::<Value>(&candidate.json().unwrap()).unwrap();
            for i in 0..base.bars() {
                if !(first..=last).contains(&(i + 1)) {
                    assert_eq!(before["performance"][i], after["performance"][i]);
                }
            }
            assert_eq!(
                draft["plan"]["target"][0].as_f64().unwrap(),
                f64::from(candidate.cutoff_at(last - 1))
            );
            assert_eq!(
                &after["patterns"].as_array().unwrap()[..base.patterns().len()],
                before["patterns"].as_array().unwrap()
            );
        }
        for (first, last) in [(1, 1), (192, 192), (7, 9), (46, 51), (80, 86)] {
            style.draft(&book, "studio", first, last, None).unwrap();
        }
        for (first, last) in [(0, 1), (1, 9), (10, 9), (192, 193)] {
            assert!(style.draft(&book, "studio", first, last, None).is_err());
        }
    }
    assert!(book.records().is_empty());
}

#[cfg(feature = "session")]
#[test]
fn favourite_ranges_share_a_take_without_moving_the_song_or_deciding_plans() {
    let mut h = song();
    let plan = proposal(&h, "live");
    let proposed = save(&mut h, "plan", plan);
    let head = h.head().to_owned();
    let mut p = chain(SONG);
    let take = json!({"format":"acid-pal/studio-take/1", "score":serde_json::from_str::<Value>(SONG).unwrap(),
        "rate":48000, "wave":"saw","stop_frame":180_000,"moves":[{"frame":8,"index":0,"value":875.0}]});
    let mark = |first, last, document| Action::Moment {
        first,
        last,
        document,
    };
    for invalid in [mark(1, 1, None), mark(1, 1, Some(p.to_string()))] {
        assert!(h.append(request(&h, "bad", invalid)).is_err());
    }
    p["take"] = json!(take.to_string());
    let a = save(&mut h, "one", mark(1, 1, Some(p.to_string())));
    let b = save(&mut h, "two", mark(2, 2, None));
    assert_ne!(a, b);
    let bytes = h.bundle().unwrap();
    assert_eq!(h.head(), head);
    assert_eq!(h.tip(), b);
    for invalid in [
        mark(0, 1, None),
        mark(2, 1, None),
        mark(2, 3, None),
        mark(1, usize::MAX, None),
    ] {
        assert!(h.append(request(&h, "bad", invalid)).is_err());
    }
    let mut foreign = request(&h, "foreign", mark(1, 2, None));
    foreign.actor = "other".into();
    assert!(h.append(foreign).is_err());
    assert_eq!(h.bundle().unwrap(), bytes);
    let mut h = History::from_bundle(&bytes).unwrap();
    assert_eq!(h.chain(&b).unwrap(), p.to_string());
    assert!(std::ptr::eq(h.chain(&a).unwrap(), h.chain(&b).unwrap()));
    let view = h.overview().unwrap();
    assert_eq!(view["versions"][2]["moment"], json!({"first":2,"last":2}));
    assert_eq!(view["proposals"][0]["state"], "pending");
    assert!(h.decision(&proposed).is_none());
    assert_eq!(h.source_record(&b).unwrap().unwrap().id, b);
    let restored = save(&mut h, "recover", Action::Restore { target: b.clone() });
    assert_eq!(h.head(), restored);
    assert_eq!(h.source_record(h.head()).unwrap().unwrap().id, b);
    assert_eq!(h.chain(h.head()).unwrap(), p.to_string());
    assert!(h.append(request(&h, "bad", mark(1, 1, None))).is_err());
}

#[cfg(feature = "session")]
fn marked_song() -> (History, Vec<String>) {
    let mut h = song();
    let mut p = chain(SONG);
    p["take"] = json!(json!({"format":"acid-pal/studio-take/1", "score":serde_json::from_str::<Value>(SONG).unwrap(),
        "rate":48000,"wave":"saw","stop_frame":null,"moves":[]}).to_string());
    let mut ids = vec![];
    for (i, (first, last)) in [(4, 4), (8, 8), (10, 10), (1, 1), (1, 4), (7, 10)]
        .into_iter()
        .enumerate()
    {
        ids.push(save(
            &mut h,
            &format!("star-{i}"),
            Action::Moment {
                first,
                last,
                document: (i == 0).then(|| p.to_string()),
            },
        ));
    }
    (h, ids)
}

#[cfg(feature = "session")]
fn pick(h: &History, ids: &[String], a: usize, b: usize, choice: Option<usize>) -> Action {
    Action::Preference {
        a: ids[a].clone(),
        b: ids[b].clone(),
        preferred: choice.map(|x| ids[x].clone()),
        tip: h.tip().to_owned(),
    }
}

#[cfg(feature = "session")]
#[test]
fn picks_replay_without_moving_the_head_changing_approvals_or_duplicating_evidence() {
    let (mut h, ids) = marked_song();
    let head = h.head().to_owned();
    let plan = proposal(&h, "waiting");
    let stage = save(&mut h, "stage", plan);
    let vote = pick(&h, &ids, 0, 1, Some(1));
    let retry = request(&h, "listen", vote.clone());
    let decision = save(&mut h, "listen", vote);
    assert!(h.append(retry).unwrap().retry);
    let result = h.favourite_memory(Some("listener")).unwrap();
    assert_eq!(result["version"], ids[1]);
    assert_eq!(result["wins"], 1);
    assert_eq!(result["decision"], decision);
    assert!(h.favourite_memory(Some("other")).is_none());
    let before = h.bundle().unwrap();
    assert_eq!(
        h.remembered().unwrap(),
        Some((8, h.current().patterns()[2].steps))
    );
    for invalid in [
        pick(&h, &ids, 1, 0, Some(1)),
        pick(&h, &ids, 0, 0, Some(0)),
        pick(&h, &ids, 1, 2, Some(0)),
        pick(&h, &ids, 0, 4, Some(4)),
        pick(&h, &ids, 0, 2, None),
        Action::Preference {
            a: head.clone(),
            b: ids[1].clone(),
            preferred: Some(ids[1].clone()),
            tip: h.tip().to_owned(),
        },
        Action::Preference {
            a: ids[0].clone(),
            b: ids[1].clone(),
            preferred: None,
            tip: stage.clone(),
        },
    ] {
        assert!(h.append(request(&h, "invalid", invalid)).is_err());
    }
    assert_eq!(h.bundle().unwrap(), before);
    let mut h = History::from_bundle(&before).unwrap();
    assert_eq!(h.favourite_memory(None).unwrap(), result);
    let replace = pick(&h, &ids, 1, 0, Some(0));
    save(&mut h, "replace", replace);
    assert_eq!(h.remembered().unwrap().unwrap().0, 4);
    assert_eq!(h.overview().unwrap()["picks"].as_array().unwrap().len(), 1);
    let clear = pick(&h, &ids, 0, 1, None);
    save(&mut h, "withdraw", clear);
    let h = reopen(&h);
    assert!(h.remembered().unwrap().is_none());
    assert_eq!(h.head(), head);
    assert!(h.decision(&stage).is_none());
    assert_eq!(h.overview().unwrap()["proposals"][0]["state"], "pending");
}

#[cfg(feature = "session")]
#[test]
fn compare_multiple_passages_resolve_net_support_and_skip_monotone_figures() {
    let (mut h, ids) = marked_song();
    assert!(h.remembered().unwrap().is_none());
    let vote = |h: &mut History, a, b, winner| {
        let action = pick(h, &ids, a, b, Some(winner));
        save(h, &format!("pick-{a}-{b}"), action)
    };
    vote(&mut h, 0, 1, 0);
    vote(&mut h, 2, 0, 2);
    vote(&mut h, 1, 2, 1);
    assert!(h.remembered().unwrap().is_none()); // every winner also lost once
    vote(&mut h, 0, 3, 3);
    assert!(h.remembered().unwrap().is_none()); // a win, but only one pitch
    vote(&mut h, 4, 5, 4);
    assert_eq!(h.remembered().unwrap().unwrap().0, 4); // first eligible bar of 1–4
    vote(&mut h, 1, 3, 1);
    let result = reopen(&h).favourite_memory(None).unwrap();
    assert_eq!(result["version"], ids[1]);
    assert_eq!(result["wins"], 2);
    assert_eq!(result["losses"], 1);
}

#[cfg(feature = "session")]
#[test]
fn remembered_set_ranks_distinct_performed_hooks_and_refills_after_withdrawal() {
    let (mut h, mut ids) = marked_song();
    let head = h.head().to_owned();
    for first in [17, 20, 24] {
        ids.push(save(
            &mut h,
            &format!("extra-{first}"),
            Action::Moment {
                first,
                last: first,
                document: None,
            },
        ));
    }
    // Identical performances at 8 and 10. Keep the fresher winner, with
    // its own evidence. Four distinct winners leave bar 4 in reserve.
    for i in [0, 1, 2, 6, 7, 8] {
        let action = pick(&h, &ids, i, 3, Some(i));
        save(&mut h, &format!("vote-{i}"), action);
    }
    let bars = |h: &History| h.remembered_set().iter().map(|m| m.0).collect::<Vec<_>>();
    assert_eq!(bars(&reopen(&h)), [24, 20, 17, 10]);
    assert_eq!(h.motif_library(None)[3]["wins"], 1);
    assert_eq!(h.remembered().unwrap(), h.remembered_set().first().copied());
    assert!(h.motif_library(Some("other")).is_empty());
    let clear = pick(&h, &ids, 3, 2, None);
    save(&mut h, "clear-duplicate", clear);
    assert_eq!(bars(&h), [24, 20, 17, 8]);
    let clear = pick(&h, &ids, 7, 3, None);
    save(&mut h, "clear-middle", clear);
    assert_eq!(bars(&reopen(&h)), [24, 17, 8, 4]);
    assert_eq!(h.head(), head);
}
