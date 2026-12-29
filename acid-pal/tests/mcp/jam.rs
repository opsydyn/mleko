use super::*;
use acid_pal::history::{Action, History, Request};

const SONG: &str = include_str!("../../compositions/ap-001/the-harmonica.json");

impl Project {
    fn song(name: &str, locked: bool) -> Self {
        let p = Self(std::env::temp_dir().join(format!("acid-jam-{name}-{}", std::process::id())));
        let mut score: Value = serde_json::from_str(SONG).unwrap();
        score["locked"] = json!(locked);
        let source = p.0.with_extension("json");
        fs::write(&source, score.to_string()).unwrap();
        p.history(&["init", source.to_str().unwrap()]);
        fs::remove_file(source).unwrap();
        p
    }
    fn history(&self, args: &[&str]) -> Value {
        let r = Command::new(PAL)
            .arg("history")
            .arg(&self.0)
            .args(args)
            .output()
            .unwrap();
        assert!(r.status.success(), "{}", String::from_utf8_lossy(&r.stderr));
        serde_json::from_slice(&r.stdout).unwrap()
    }
    fn jam(&self) -> Client {
        let mut c = self.launch("jam", "astra-6-3");
        c.open();
        c
    }
}

fn idea(op: &str, pitch: u8) -> Value {
    json!({"operation_id":op,"note":"Hear the slide land higher in the second bar.",
        "edits":[{"bar":82,"step":10,"value":{"note":{"pitch":pitch,"accent":true,"gate":10,"slide":false}}}],
        "curve":"smooth","target":[710,null,null,null,0.82]})
}
fn batch(pins: &Value) -> Value {
    json!({"head":pins["head"],"tip":pins["tip"],"first":81,"last":82,
          "batch_id":"pair","plans":[idea("lift",50),idea("drop",38)]})
}

#[test]
fn only_four_tools_and_real_decisions_round_trip_across_a_second_session() {
    let p = Project::song("loop", false);
    let mut c = p.jam();
    let list = c.request("tools/list", json!({}));
    let tools = list["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 4);
    for name in [
        "jam_accept",
        "history.restore",
        "composition.fork",
        "song.propose",
        "studio.transport",
    ] {
        assert_eq!(c.tool(name, json!({}))["error"]["code"], -32602);
    }
    c.reject(
        "jam_context",
        json!({"first":1,"last":2,"performance":true}),
    );
    let ctx = c.ok("jam_context", json!({"first":81,"last":82}));
    let phrase = &ctx["result"]["phrase"];
    assert_eq!(phrase["previous"]["bar"], 80);
    assert_eq!(phrase["bars"][1]["pattern"], 13);
    assert!(
        phrase["bars"][1]["steps"]
            .as_str()
            .unwrap()
            .contains("45/7> 46/10")
    );
    assert_eq!(phrase["next"]["bar"], 83);
    assert_eq!(phrase["bars"][0]["dials"][0], 90.);
    c.reject("jam_context", json!({"first":1,"last":9}));
    let rehearsal = c.ok(
        "jam_rehearse",
        json!({"head":ctx["head"],"tip":ctx["tip"],"first":81,"last":82,"plan":idea("lift",50)}),
    );
    let measure = &rehearsal["result"]["plans"][0];
    assert!(measure["difference_rms"].as_f64().unwrap() > 0.);
    assert_eq!(measure["impact"]["phrase"][0]["steps"], json!([10]));
    assert!(!p.0.join("agent-output").exists());
    let sent = c.ok("jam_submit", batch(&ctx));
    assert_eq!(sent["result"]["plans"][0]["levels"], measure["levels"]);
    assert_eq!(sent["result"]["plans"][1]["reply_slot"], 1);
    assert_eq!(sent["result"]["plans"][0]["reply_slot"], 2);
    let path = sent["result"]["file"].as_str().unwrap();
    let bytes = fs::read(path).unwrap();
    let mut h = History::from_bundle(&bytes).unwrap();
    assert_eq!(h.head(), h.initial());
    assert_eq!(h.records().len(), 2);
    assert_eq!(h.tip(), sent["result"]["export_tip"]);
    assert_eq!(c.ok("jam_history", json!({}))["result"]["total"], 0);
    drop(c);
    let mut c = p.jam();
    assert_eq!(c.ok("jam_submit", batch(&ctx)), sent);
    let mut collision = batch(&ctx);
    collision["plans"][1]["note"] = json!("Changed intent under same batch ID");
    c.reject("jam_submit", collision);
    assert_eq!(fs::read(path).unwrap(), bytes);
    // Simulate an explicit operator decision in a disposable copy.
    let id = h.records()[0].id.clone();
    let candidate = h.candidate(&id).unwrap().json().unwrap();
    h.append(Request {
        expected: h.head().into(),
        actor: "operator".into(),
        operation_id: "pick".into(),
        action: Action::Accept {
            proposal: id.clone(),
        },
    })
    .unwrap();
    assert_eq!(h.current().json().unwrap(), candidate);
    let file = p.0.join("return.json");
    fs::write(&file, h.bundle().unwrap()).unwrap();
    let returned = Project(p.0.join("next"));
    returned.history(&["import", file.to_str().unwrap(), "--after", path]);
    let mut next = returned.jam();
    let log = next.ok("jam_history", json!({}));
    let events = &log["result"]["entries"];
    assert_eq!(events[0]["event"]["plan"]["state"], "accepted");
    assert_eq!(events[1]["event"]["plan"]["state"], "stale");
    let inspect = |client: &mut Client, at: &str| {
        client.ok("jam_context", json!({"first":81,"last":82,"at":at}))["result"]["phrase"].clone()
    };
    assert_eq!(inspect(&mut next, &id), inspect(&mut next, h.head()));
    assert_eq!(inspect(&mut next, h.initial()), *phrase);
    next.reject("jam_submit", batch(&ctx));
    let recent = next.ok("jam_context", json!({"first":81,"last":82,"memory":true}));
    let memory = &recent["result"]["memory"];
    assert_eq!(memory["examples"].as_array().unwrap().len(), 1);
    assert_eq!(memory["examples"][0]["decision"], h.tip());
    assert_eq!(memory["counts"]["accented_notes_up"]["accepted"], 1);
    // The operator's vote can carry a hook to a different passage, but
    // fresh, reviewer-filtered and explicit choices retain precedence.
    let mut brief = json!({"first":93,"last":96,"memory":true,"direction":{
        "tension":65,"density":40,"aggression":30,"restraint":50
    }});
    let remembered = next.ok("jam_context", brief.clone());
    let arc = &remembered["result"]["direction"]["plan"];
    assert_eq!(arc["inspired_by"], h.tip());
    assert_eq!(arc["motif"], 82);
    let heard = next.ok(
        "jam_rehearse",
        json!({"head":h.head(),"tip":h.tip(),"first":93,"last":96,"plan":arc,"memory":true}),
    );
    assert_eq!(heard["result"]["plans"][0]["inspiration"]["basis"], "motif");
    brief["reviewer"] = json!("guest");
    let ignored = next.ok("jam_context", brief.clone());
    assert!(
        ignored["result"]["direction"]["plan"]
            .get("inspired_by")
            .is_none()
    );
    brief["reviewer"] = json!("operator");
    brief["direction"]["motif"] = json!(81);
    let explicit = next.ok("jam_context", brief.clone());
    assert_eq!(explicit["result"]["direction"]["plan"]["motif"], 81);
    assert!(
        explicit["result"]["direction"]["plan"]
            .get("inspired_by")
            .is_none()
    );
    brief["at"] = json!(h.initial());
    next.reject("jam_context", brief);
    let mut plan = idea("answer", 38);
    plan["inspired_by"] = json!(h.tip());
    plan["note"] = json!("Keep the accented landing but drop it an octave.");
    let mut args = json!({"head":h.head(),"tip":h.tip(),"first":81,"last":82,"plans":[plan],"batch_id":"answer"});
    let reply = next.ok("jam_submit", args.clone());
    let answer = &reply["result"]["plans"][0];
    assert_eq!(answer["inspiration"]["decision"], h.tip());
    assert!(
        answer["new_changes"]
            .as_array()
            .unwrap()
            .contains(&json!("matched_pitch_down"))
    );
    let output =
        History::from_bundle(&fs::read(reply["result"]["file"].as_str().unwrap()).unwrap())
            .unwrap();
    let (_, packet) = output.proposal(output.tip()).unwrap();
    assert!(packet.note().starts_with("[accepted #3 "));
    assert_eq!(output.head(), h.head());
    assert!(output.decision(output.tip()).is_none());
    args["plans"][0]["inspired_by"] = json!(id);
    args["batch_id"] = json!("invalid");
    next.reject("jam_submit", args);
    assert_eq!(next.ok("jam_history", json!({})), log);
}

#[test]
fn tampering_bad_second_plan_and_duplicate_music_publish_nothing() {
    let p = Project::song("atomic", false);
    let mut c = p.jam();
    let pins = c.ok("jam_history", json!({}));
    let mut bad = batch(&pins);
    bad["plans"][1]["edits"][0]["value"] = json!("rest");
    c.reject("jam_submit", bad);
    let mut dup = batch(&pins);
    dup["plans"][1] = idea("alias", 50);
    c.reject("jam_submit", dup);
    for (field, v) in [
        ("batch_id", json!("../out")),
        ("actor", json!("dj")),
        ("plans", json!([])),
        ("approve", json!(true)),
        ("last", json!(89)),
    ] {
        let mut args = batch(&pins);
        args[field] = v;
        c.reject("jam_submit", args);
    }
    assert!(!p.0.join("agent-output").exists());
    assert_eq!(p.history(&["status"])["changes"], 0);
}

#[test]
fn journal_tip_locks_and_persistent_kill_protect_the_song() {
    let locked = Project::song("locked", true);
    let mut c = locked.jam();
    let pins = c.ok("jam_history", json!({}));
    assert_eq!(pins["locked"], true);
    c.reject("jam_submit", batch(&pins));
    let p = Project::song("stop", false);
    let mut c = p.jam();
    let pins = c.ok("jam_history", json!({}));
    for i in 1..=9 {
        let label = format!("mark{i}");
        p.history(&[
            "checkpoint",
            &label,
            "--id",
            &label,
            "--actor",
            "dj",
            "--expect",
            pins["head"].as_str().unwrap(),
        ]);
    }
    let recent = c.ok("jam_history", json!({}));
    assert_eq!(pins["head"], recent["head"]);
    assert_ne!(pins["tip"], recent["tip"]);
    assert_eq!(recent["result"]["entries"].as_array().unwrap().len(), 8);
    let earlier = c.ok(
        "jam_history",
        json!({"before":recent["result"]["next_before"]}),
    );
    assert_eq!(earlier["result"]["entries"][0]["event"]["name"], "mark1");
    assert!(earlier["result"]["next_before"].is_null());
    c.reject("jam_submit", batch(&pins));
    p.switch("kill");
    let mut c = p.jam();
    assert_eq!(
        c.ok("jam_context", json!({"first":81,"last":84,"at":"mark1"}))["agents_enabled"],
        false
    );
    c.reject("jam_submit", batch(&recent));
    c.reject("jam_rehearse",json!({"head":recent["head"],"tip":recent["tip"],"first":81,"last":82,"plan":idea("lift",50)}));
    p.switch("resume");
    assert_eq!(c.ok("jam_history", json!({})), recent);
    assert!(!p.0.join("agent-output").exists());
}

#[test]
fn combine_sources_in_a_pending_descendant() {
    let p = Project::song("combine", false);
    let mut c = p.jam();
    let pins = c.ok("jam_history", json!({}));
    let mut args = batch(&pins);
    args["plans"][1]["target"] = json!([910, 0.9, null, null, 0.95]);
    let sent = c.ok("jam_submit", args);
    let path = sent["result"]["file"].as_str().unwrap();
    let child = Project(p.0.join("child"));
    child.history(&["import", path]);
    let mut next = child.jam();
    let ctx = next.ok("jam_history", json!({}));
    let sources = &sent["result"]["plans"];
    let pick = json!({"operation_id":"mix","note":"Lift notes with drop cutoff","notes":sources[0]["proposal"],"automation":sources[1]["proposal"],"lanes":[true,false,false,false,false]});
    let mut request = json!({"head":ctx["head"],"tip":ctx["tip"],"first":81,"last":82,"plan":pick});
    let rehearsal = next.ok("jam_rehearse", request.clone());
    request["plan"]["notes"] = json!("missing");
    next.reject("jam_rehearse", request);
    let result=next.ok("jam_submit",json!({"head":ctx["head"],"tip":ctx["tip"],"first":81,"last":82,"plans":[pick],"batch_id":"mix"}));
    assert_eq!(
        result["result"]["plans"][0]["levels"],
        rehearsal["result"]["plans"][0]["levels"]
    );
    let h = History::from_bundle(&fs::read(result["result"]["file"].as_str().unwrap()).unwrap())
        .unwrap();
    assert_eq!(h.head(), h.initial());
    let score = h.candidate(h.tip()).unwrap();
    let doc: Value = serde_json::from_str(&score.json().unwrap()).unwrap();
    let base: Value = serde_json::from_str(SONG).unwrap();
    assert_eq!(doc["performance"][81]["cutoff_hz"], 910);
    assert_eq!(
        doc["performance"][81]["resonance"],
        base["performance"][81]["resonance"]
    );
    assert_eq!(
        doc["patterns"][score.order()[81] - 1]["steps"][9]["note"]["pitch"],
        50
    );
    assert_eq!(score.order()[82..], h.current().order()[82..]);
    assert_eq!(next.ok("jam_history", json!({})), ctx);
}

#[test]
fn arc_maps_the_song_and_checks_every_scene_before_publication() {
    let p = Project::song("arc", false);
    let mut c = p.jam();
    let ctx = c.ok("jam_context", json!({"first":81,"last":82}));
    assert_eq!(ctx["result"]["order"].as_array().unwrap().len(), 192);
    assert_eq!(ctx["result"]["sections"][3]["name"], "Mirage");
    let fixture: Value = serde_json::from_str(include_str!(
        "../../compositions/ap-001/the-harmonica.arc.json"
    ))
    .unwrap();
    let mut args = json!({"head":ctx["head"],"tip":ctx["tip"],"first":93,"last":96,"batch_id":"arc","plans":[fixture["plan"]]});
    let result = c.ok("jam_submit", args.clone());
    let plan = &result["result"]["plans"][0];
    assert_eq!(plan["other_scenes"].as_array().unwrap().len(), 3);
    assert_eq!(plan["impact"]["scenes"][1]["role"], "build");
    assert!(plan["other_scenes"][2]["levels"]["rms"].as_f64().unwrap() > 0.);
    assert_eq!(c.ok("jam_history", json!({}))["tip"], ctx["tip"]);
    args["batch_id"] = json!("bad");
    args["plans"][0]["scenes"][3]["last"] = json!(193);
    c.reject("jam_submit", args);
    assert!(!p.0.join("jam.astra-6-3.bad.history.json").exists());
}

#[cfg(feature = "arrangement")]
#[test]
fn recorded_context_ranks_only_complete_bars_and_preserves_the_performance() {
    use acid_pal::{
        score::{Score, Step},
        studio::chain::Chain,
    };
    let p =
        Project(std::env::temp_dir().join(format!("acid-jam-performance-{}", std::process::id())));
    let score = Score::parse(SONG).unwrap();
    let mut run = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let mut line = [Step::Rest; 16];
    line[0] = Step::Note {
        pitch: 48,
        gate: 6,
        accent: true,
        slide: true,
    };
    line[1] = Step::Note {
        pitch: 41,
        gate: 6,
        accent: true,
        slide: false,
    };
    run.answer(1, &[line, line]).unwrap();
    run.set([Some(700.), None, None, None, None]).unwrap();
    while run.bar() < 2 {
        run.fill(&mut [0.; 256]);
    }
    run.set([None; 5]).unwrap();
    while run.bar() < 4 {
        run.fill(&mut [0.; 256]);
    }
    run.stop();
    while !run.finished() {
        run.fill(&mut [0.; 512]);
    }
    let take = run.take().unwrap();
    let project = json!({"format":"acid-pal/chain-project/1","name":"Live","score":score.json().unwrap(),
        "take":take.json().unwrap(),"alternate":null,"phrase":null,"review":null,"sideB":false,
        "bar":1,"first":1,"last":3,"step":1,"lane":0,"seed":303,"pattern":1,
        "held":[null,null,null,null,null],"curve":"ease_in","eco":false,"small":true});
    let mut h = History::new(
        [2; 16],
        acid_pal::history::Source::file(project.to_string()).unwrap(),
    )
    .unwrap();
    let follow = json!({"first":4,"last":5,"respond_to":2,"performance":true});
    let mismatch = Project(p.0.with_extension("unpromoted"));
    let initial = p.0.with_extension("initial.json");
    fs::write(&initial, h.bundle().unwrap()).unwrap();
    mismatch.history(&["import", initial.to_str().unwrap()]);
    fs::remove_file(initial).unwrap();
    mismatch.jam().reject("jam_context", follow.clone());
    h.append(Request {
        actor: "listener".into(),
        expected: h.head().into(),
        operation_id: "keep".into(),
        action: Action::Promote { first: 2, last: 3 },
    })
    .unwrap();
    let source = p.0.with_extension("json");
    fs::write(&source, h.bundle().unwrap()).unwrap();
    p.history(&["import", source.to_str().unwrap()]);
    fs::remove_file(source).unwrap();
    let mut c = p.jam();
    let before = c.ok("jam_history", json!({}));
    let args = json!({"first":2,"last":3,"performance":true});
    let view = c.ok("jam_context", args.clone());
    assert_eq!(view, c.ok("jam_context", args));
    let perf = &view["result"]["performance"];
    assert_eq!(perf["complete_bars"], 3);
    assert_eq!(perf["session"], h.initial());
    let reply = c.ok("jam_context", follow);
    let response = &reply["result"]["response"];
    assert_eq!(response["call_slides"], 1);
    assert_eq!(response["call_accents"], 2);
    assert_eq!(response["motion"]["released"][0], true);
    assert_eq!(perf["gestures"][0]["exit"][0], Value::Null);
    assert_eq!(perf["gestures"][0]["held"][0], 700.);
    assert_eq!(perf["gestures"][0]["releases"][0], 1);
    assert_eq!(perf["gestures"][1]["held"][0], Value::Null);
    assert!(!perf.to_string().contains("studio-take"));
    let top = &perf["highlights"][0];
    assert_eq!(top["first"], 2);
    assert_eq!(top["slides"], 2);
    assert_eq!(top["accents"], 4);
    let suggestions = top["suggestions"].as_array().unwrap();
    assert_eq!(suggestions.len(), 2);
    for draft in suggestions {
        let mut req = draft.clone();
        req["head"] = before["head"].clone();
        req["tip"] = before["tip"].clone();
        c.ok("jam_rehearse", req);
    }
    let partial = c.ok(
        "jam_context",
        json!({"first":4,"last":4,"performance":true}),
    );
    let incomplete = &partial["result"]["performance"];
    assert_eq!(incomplete["requested_complete"], false);
    assert!(incomplete.get("gestures").is_none());
    assert_eq!(before, c.ok("jam_history", json!({})));
}

#[test]
fn rehearsal_recognises_a_renamed_rejection_in_a_new_agent_session() {
    let p = Project::song("recall", false);
    let mut c = p.jam();
    let pins = c.ok("jam_history", json!({}));
    let sent = c.ok("jam_submit", batch(&pins));
    drop(c);
    let path = sent["result"]["file"].as_str().unwrap();
    let mut h = History::from_bundle(&fs::read(path).unwrap()).unwrap();
    let proposal = h.records()[0].id.clone();
    h.append(Request {
        expected: h.head().into(),
        actor: "operator".into(),
        operation_id: "pass".into(),
        action: Action::Reject { proposal },
    })
    .unwrap();
    let saved = p.0.join("reviewed.json");
    fs::write(&saved, h.bundle().unwrap()).unwrap();
    let next = Project(p.0.join("reopened"));
    next.history(&["import", saved.to_str().unwrap(), "--after", path]);
    let mut c = next.jam();
    let before = c.ok("jam_history", json!({}));
    let recall = c.ok("jam_context", json!({"first":1,"last":2,"memory":true}));
    let archive = &recall["result"]["memory"]["repertoire"];
    assert_eq!(archive["decisions"], 1);
    assert_eq!(archive["rejected"][0]["decision"], h.tip());
    assert_eq!(archive["motifs"], json!([]));
    let mut req =
        json!({"head":h.head(),"tip":h.tip(),"first":81,"last":82,"plan":idea("renamed",50)});
    let fresh = c.ok("jam_rehearse", req.clone());
    assert!(fresh["result"]["plans"][0].get("prior_results").is_none());
    req["reviewer"] = json!("guest");
    c.reject("jam_rehearse", req.clone());
    req["memory"] = json!(true);
    let filtered = c.ok("jam_rehearse", req.clone());
    assert_eq!(filtered["result"]["plans"][0]["prior_results"], json!([]));
    req["reviewer"] = json!("operator");
    let repeat = c.ok("jam_rehearse", req.clone());
    assert_eq!(
        repeat["result"]["plans"][0]["prior_results"][0]["decision"],
        h.tip()
    );
    req["plan"]["edits"][0]["value"]["note"]["accent"] = json!(false);
    let variation = c.ok("jam_rehearse", req);
    assert_eq!(variation["result"]["plans"][0]["prior_results"], json!([]));
    assert_eq!(before, c.ok("jam_history", json!({})));
}

fn direction_request() -> Value {
    json!({"first":93,"last":96,"direction":{"tension":50,"density":50,"aggression":50,"restraint":50,"motif":81,"length":2}})
}

#[test]
fn producer_directions_shape_one_rehearsable_arc_without_writing() {
    let p = Project::song("directions", false);
    let mut c = p.jam();
    let before = c.ok("jam_history", json!({}));
    let read = |c: &mut Client, key: &str, v: u8| {
        let mut args = direction_request();
        args["direction"][key] = json!(v);
        c.ok("jam_context", args)["result"]["direction"].clone()
    };
    let scene = |d: &Value, role: &str, lane: usize| {
        d["plan"]["scenes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["role"] == role)
            .unwrap()["target"][lane]
            .as_f64()
            .unwrap()
    };
    for (key, role, lane) in [
        ("tension", "build", 0),
        ("tension", "build", 1),
        ("aggression", "drop", 2),
        ("aggression", "drop", 4),
        ("restraint", "build", 0),
    ] {
        let lo = scene(&read(&mut c, key, 0), role, lane);
        let hi = scene(&read(&mut c, key, 100), role, lane);
        assert!(if key == "restraint" { hi < lo } else { hi > lo });
    }
    let count = |d: &Value| {
        d["attacks_per_bar"]
            .as_array()
            .unwrap()
            .iter()
            .map(|n| n.as_u64().unwrap())
            .sum::<u64>()
    };
    let sparse = read(&mut c, "density", 0);
    let dense = read(&mut c, "density", 100);
    assert!(count(&sparse) < count(&dense));
    assert_eq!(dense, read(&mut c, "density", 100));
    for d in [&dense, &sparse] {
        assert_eq!(d["span"], json!([89, 104]));
        let mut bar = 89;
        for s in d["plan"]["scenes"].as_array().unwrap() {
            assert_eq!(s["first"], bar);
            bar = s["last"].as_u64().unwrap() + 1;
        }
        assert_eq!(bar, 105);
    }
    let rehearsal=c.ok("jam_rehearse",json!({"head":before["head"],"tip":before["tip"],"first":93,"last":96,"plan":dense["plan"]}));
    assert!(
        rehearsal["result"]["plans"][0]["other_scenes"]
            .as_array()
            .unwrap()
            .len()
            >= 3
    );
    for (key, n) in [
        ("tension", 101),
        ("restraint", -1),
        ("length", 5),
        ("motif", 0),
        ("mood", 7),
    ] {
        let mut args = direction_request();
        args["direction"][key] = json!(n);
        c.reject("jam_context", args);
    }
    for (first, last) in [(1, 4), (12, 12), (188, 191)] {
        let mut args = direction_request();
        args["first"] = json!(first);
        args["last"] = json!(last);
        c.reject("jam_context", args);
    }
    assert_eq!(before, c.ok("jam_history", json!({})));
    p.switch("kill");
    c.reject("jam_context", direction_request());
    Project::song("directlocked", true)
        .jam()
        .reject("jam_context", direction_request());
}

#[test]
fn call_and_response_is_local_deterministic_and_rehearsable() {
    let p = Project::song("response", false);
    let mut c = p.jam();
    let before = c.ok("jam_history", json!({}));
    let args = json!({"first":81,"last":84,"respond_to":80,"memory":true});
    let ctx = c.ok("jam_context", args.clone());
    assert_eq!(ctx, c.ok("jam_context", args));
    let response = &ctx["result"]["response"];
    assert_eq!(response["recommended"], "Release");
    assert_eq!(response["closing_pitches"], json!([36, 38]));
    assert_eq!(response["original_attacks"], json!([3, 3, 3, 6]));
    let ideas = response["suggestions"].as_array().unwrap();
    assert_eq!(ideas.len(), 3);
    assert_eq!(ideas[0]["attacks"], json!([3, 5, 3, 8]));
    assert_eq!(ideas[1]["attacks"], json!([4, 4, 5, 8]));
    assert_eq!(ideas[2]["attacks"], json!([1, 1, 1, 5]));
    let mut plans = vec![];
    for idea in ideas {
        let plan = &idea["plan"];
        assert_eq!(plan["target"], json!([null, null, null, null, null]));
        assert!(plan["edits"].as_array().unwrap().iter().all(|e| {
            (81..=84).contains(&e["bar"].as_u64().unwrap())
                && (2..=15).contains(&e["step"].as_u64().unwrap())
        }));
        let result = c.ok(
            "jam_rehearse",
            json!({"head":ctx["head"],"tip":ctx["tip"],"first":81,"last":84,"plan":plan}),
        );
        assert!(
            result["result"]["plans"][0]["difference_rms"]
                .as_f64()
                .unwrap()
                > 0.
        );
        plans.push(plan);
    }
    assert_eq!(before, c.ok("jam_history", json!({})));
    assert!(!p.0.join("agent-output").exists());
    let sent = c.ok("jam_submit",json!({"head":ctx["head"],"tip":ctx["tip"],"first":81,"last":84,"batch_id":"answers","plans":plans}));
    assert_eq!(sent["result"]["status"], "awaiting_human_review");
    assert_eq!(sent["result"]["plans"][2]["reply_slot"], 1);
    assert_eq!(before, c.ok("jam_history", json!({})));
}

#[test]
fn response_follows_call_density_and_honours_locks_and_stop() {
    let p = Project::song("guardresponse", false);
    let mut c = p.jam();
    let args = json!({"first":81,"last":84,"respond_to":1});
    let result = c.ok("jam_context", args.clone());
    assert_eq!(result["result"]["response"]["recommended"], "Build");
    assert_eq!(
        result["result"]["response"]["closing_pitches"],
        json!([38, 38])
    );
    for bar in [0, 81, 85] {
        c.reject(
            "jam_context",
            json!({"first":81,"last":84,"respond_to":bar}),
        );
    }
    let mut mixed = direction_request();
    mixed["respond_to"] = json!(1);
    c.reject("jam_context", mixed);
    p.switch("kill");
    c.reject("jam_context", args.clone());
    Project::song("lockresponse", true)
        .jam()
        .reject("jam_context", args);
}

#[test]
fn responses_reuse_only_local_slots_and_protect_the_loop_seam() {
    let p = Project::song("response-seams", false);
    let mut c = p.jam();
    let mut roles = std::collections::BTreeSet::new();
    for first in (9..=185).step_by(8) {
        let last = first + 7;
        let ctx = c.ok(
            "jam_context",
            json!({"first":first,"last":last,"respond_to":1}),
        );
        let response = &ctx["result"]["response"];
        let ideas = response["suggestions"].as_array().unwrap();
        assert_eq!(
            ideas.len() + response["skipped"].as_array().unwrap().len(),
            3
        );
        for idea in ideas {
            roles.insert(idea["role"].as_str().unwrap().to_owned());
            let edits = idea["plan"]["edits"].as_array().unwrap();
            assert!((1..=16).contains(&edits.len()));
            let mut used = std::collections::BTreeSet::new();
            for e in edits {
                let bar = e["bar"].as_u64().unwrap();
                assert!((first..=last).contains(&bar));
                assert!((2..=15).contains(&e["step"].as_u64().unwrap()));
                used.insert(bar);
            }
            assert_eq!(idea["slots"], used.len());
        }
    }
    assert_eq!(roles.len(), 3);
    assert!(!p.0.join("agent-output").exists());
}

#[cfg(feature = "arrangement")]
#[test]
fn recorded_answers_follow_continuous_motion_and_ignore_the_next_downbeat() {
    use acid_pal::score::Score;
    let score = Score::parse(SONG).unwrap();
    let observe = |name: &str, a: u32, b: u32, release: bool| {
        let p = Project(
            std::env::temp_dir().join(format!("acid-gesture-{name}-{}", std::process::id())),
        );
        // 142 BPM at 48 kHz. Stop just into bar three.
        let end = 162254;
        let mut moves = vec![json!({"frame":0,"index":0,"value":a})];
        if release {
            moves.push(json!({"frame":90000,"index":0,"value":null}));
        }
        moves.push(json!({"frame":end-1,"index":0,"value":b}));
        moves.push(json!({"frame":end,"index":0,"value":1900}));
        let take = json!({"format":"acid-pal/studio-take/1","score":serde_json::from_str::<Value>(SONG).unwrap(),"wave":score.wave(),"rate":48000,"stop_frame":end+256,"moves":moves});
        let project = json!({"format":"acid-pal/chain-project/1","name":"Gesture","score":score.json().unwrap(),
            "take":take.to_string(),"alternate":null,"phrase":null,"review":null,"sideB":false,
            "bar":1,"first":1,"last":2,"step":1,"lane":0,"seed":303,"pattern":1,
            "held":[null,null,null,null,null],"curve":"smooth","eco":false,"small":false});
        let h = History::new(
            [4; 16],
            acid_pal::history::Source::file(project.to_string()).unwrap(),
        )
        .unwrap();
        let file = p.0.with_extension("json");
        fs::write(&file, h.bundle().unwrap()).unwrap();
        p.history(&["import", file.to_str().unwrap()]);
        fs::remove_file(file).unwrap();
        let mut client = p.jam();
        let before = client.ok("jam_history", json!({}));
        let args = json!({"first":81,"last":84,"respond_to":2,"performance":true});
        let view = client.ok("jam_context", args.clone());
        assert_eq!(view, client.ok("jam_context", args));
        let r = &view["result"]["response"];
        assert_eq!(r["motion"]["exit"][0], json!(b as f64));
        assert_eq!(r["motion"]["released"][0], release);
        assert_eq!(r["motion"]["votes"][1], 0);
        assert_eq!(view["result"]["performance"]["requested_complete"], false);
        client.reject(
            "jam_context",
            json!({"first":81,"last":84,"respond_to":3,"performance":true}),
        );
        assert_eq!(before, client.ok("jam_history", json!({})));
        r.clone()
    };
    let up = observe("rise", 150, 750, false);
    let down = observe("ease", 750, 150, false);
    let interrupted = observe("release", 150, 750, true);
    assert_eq!(up["motion"]["contour"], "rise");
    assert_eq!(down["motion"]["contour"], "ease");
    assert_eq!(interrupted["motion"]["contour"], "neutral");
    assert_eq!(up["live_direction"]["role"], "Build");
    assert_eq!(down["live_direction"]["role"], "Release");
    assert_eq!(
        up["live_direction"]["plan"]["target"],
        json!([null, null, null, null, null])
    );
    assert_eq!(up["live_direction"]["wait"], false);
    assert_eq!(up["recommended"], "Build");
    assert_eq!(down["recommended"], "Release");
    for i in 0..3 {
        let plan = &up["suggestions"][i]["plan"];
        assert_ne!(plan["edits"], down["suggestions"][i]["plan"]["edits"]);
        assert_eq!(plan["target"], json!([null, null, null, null, null]));
    }
}

#[test]
fn exchanges_follow_connected_acceptances_across_restarts_and_restores() {
    let root = Project::song("exchange", false);
    let mut projects = Vec::<Project>::new();
    let mut checkpoint = String::new();
    for (index, role) in ["Echo", "Build", "Release", "Echo"].iter().enumerate() {
        let first = 81 + 4 * index;
        let mut c = projects.last().unwrap_or(&root).jam();
        let before = c.ok("jam_history", json!({}));
        let args = json!({"first":first,"last":first+3,"respond_to":first-1,"memory":true});
        let ctx = c.ok("jam_context", args.clone());
        assert_eq!(ctx, c.ok("jam_context", args.clone()));
        let r = &ctx["result"]["response"];
        assert_eq!(
            r["exchange"]["newest_first"].as_array().unwrap().len(),
            index
        );
        if index > 0 {
            assert_eq!(r["recommended"], *role);
            assert_eq!(r["exchange"]["motif"], json!([36, 38]));
            let mut other = args.clone();
            other["reviewer"] = json!("another");
            assert_eq!(
                c.ok("jam_context", other)["result"]["response"]["exchange"]["newest_first"],
                json!([])
            );
        }
        if index == 2 {
            assert_eq!(r["exchange"]["consecutive_additions"], 2);
            assert_eq!(r["skipped"][0]["role"], "Build");
        }
        let plan = &r["suggestions"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["role"] == *role)
            .unwrap()["plan"];
        if index == 3 {
            let mut plain = args;
            plain["memory"] = json!(false);
            let fresh = c.ok("jam_context", plain);
            assert_eq!(r["closing_pitches"], json!([45, 41]));
            let pitches = |p: &Value| {
                p["edits"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|e| e["value"]["note"]["pitch"].as_u64().unwrap())
                    .collect::<Vec<_>>()
            };
            assert_eq!(pitches(plan), [36, 38, 36, 50]);
            assert_eq!(
                pitches(&fresh["result"]["response"]["suggestions"][0]["plan"]),
                [45, 41, 45, 41]
            );
            assert_eq!(before, c.ok("jam_history", json!({})));
            break;
        }
        let sent=c.ok("jam_submit",json!({"first":first,"last":first+3,"head":ctx["head"],"tip":ctx["tip"],"batch_id":format!("test-{index}"),"plans":[plan]}));
        drop(c);
        let bytes = fs::read(sent["result"]["file"].as_str().unwrap()).unwrap();
        let mut h = History::from_bundle(&bytes).unwrap();
        h.append(Request {
            actor: "listener".into(),
            expected: h.head().into(),
            operation_id: format!("keep-{index}"),
            action: Action::Accept {
                proposal: sent["result"]["plans"][0]["proposal"]
                    .as_str()
                    .unwrap()
                    .into(),
            },
        })
        .unwrap();
        if index == 0 {
            checkpoint = h.head().into();
        }
        let saved = root.0.join(format!("turn{index}.json"));
        fs::write(&saved, h.bundle().unwrap()).unwrap();
        let current = Project(root.0.join(format!("next{index}")));
        current.history(&["import", saved.to_str().unwrap()]);
        projects.push(current);
        if index == 2 {
            h.append(Request {
                actor: "listener".into(),
                expected: h.head().into(),
                operation_id: "undo".into(),
                action: Action::Restore {
                    target: checkpoint.clone(),
                },
            })
            .unwrap();
            fs::write(&saved, h.bundle().unwrap()).unwrap();
            let restored = Project(root.0.join("restored"));
            restored.history(&["import", saved.to_str().unwrap()]);
            let mut c = restored.jam();
            for (call, count) in [(84, 1), (92, 0)] {
                let view = c.ok(
                    "jam_context",
                    json!({"first":call+1,"last":call+4,"respond_to":call,"memory":true}),
                );
                assert_eq!(
                    view["result"]["response"]["exchange"]["newest_first"]
                        .as_array()
                        .unwrap()
                        .len(),
                    count
                );
            }
        }
    }
}

#[test]
fn long_arcs_fit_every_length_and_keep_the_whole_decision_pending() {
    let p = Project::song("long-arc", false);
    let mut c = p.jam();
    let before = c.ok("jam_history", json!({}));
    let mut args = direction_request();
    args["first"] = json!(17);
    args["last"] = json!(20);
    args["direction"]["density"] = json!(25);
    for n in 16..=64 {
        args["direction"]["arc_bars"] = json!(n);
        let ctx = c.ok("jam_context", args.clone());
        let arc = &ctx["result"]["direction"];
        assert_eq!(arc["span"], json!([17, 16 + n]));
        assert_eq!(arc["attacks_per_bar"].as_array().unwrap().len(), n);
        let scenes = arc["plan"]["scenes"].as_array().unwrap();
        assert_eq!(scenes.len(), 8);
        let mut next = 17;
        for scene in scenes {
            assert_eq!(scene["first"], next);
            let end = scene["last"].as_u64().unwrap();
            assert!((next + 1..=next + 7).contains(&end));
            next = end + 1;
        }
        assert_eq!(next, 17 + n as u64);
        assert_eq!(arc["first"], scenes[5]["first"]);
        assert_eq!(arc["last"], scenes[5]["last"]);
        assert!(
            scenes[1]["target"][0].as_f64().unwrap() < scenes[5]["target"][0].as_f64().unwrap()
        );
        if n != 64 {
            continue;
        }
        assert_eq!(ctx, c.ok("jam_context", args.clone()));
        let sent=c.ok("jam_submit",json!({"head":ctx["head"],"tip":ctx["tip"],"first":arc["first"],"last":arc["last"],"batch_id":"extended","plans":[arc["plan"]]}));
        assert_eq!(sent["result"]["status"], "awaiting_human_review");
        assert_eq!(
            sent["result"]["plans"][0]["other_scenes"]
                .as_array()
                .unwrap()
                .len(),
            7
        );
        let h = History::from_bundle(&fs::read(sent["result"]["file"].as_str().unwrap()).unwrap())
            .unwrap();
        assert_eq!(h.head(), h.initial());
        let candidate = h.candidate(h.tip()).unwrap();
        let doc: Value = serde_json::from_str(&candidate.json().unwrap()).unwrap();
        let base: Value = serde_json::from_str(SONG).unwrap();
        let row = |bar: usize| &candidate.patterns()[candidate.order()[bar - 1] - 1].steps;
        for bar in [32, 64] {
            assert!(matches!(
                row(bar)[15],
                acid_pal::score::Step::Note { slide: true, .. }
            ));
            assert!(matches!(
                row(bar + 1)[0],
                acid_pal::score::Step::Note { accent: true, .. }
            ));
        }
        for bar in 73..=80 {
            assert_eq!(row(bar), row(81 + (bar - 73) % 2));
        }
        for i in (0..16).chain(80..192) {
            assert_eq!(doc["performance"][i], base["performance"][i]);
        }
    }
    for n in [0, 15, 65] {
        args["direction"]["arc_bars"] = json!(n);
        c.reject("jam_context", args.clone());
    }
    args["first"] = json!(130);
    args["last"] = json!(133);
    args["direction"]["arc_bars"] = json!(64);
    c.reject("jam_context", args);
    assert_eq!(before, c.ok("jam_history", json!({})));
}

#[test]
fn splice_rehearsal_checks_joins_and_publishes_a_pinned_descendant() {
    let p = Project::song("splice", false);
    let mut c = p.jam();
    let initial = c.ok("jam_history", json!({}));
    let mut brief = direction_request();
    let mut plans = vec![];
    for tension in [10, 90] {
        brief["direction"]["tension"] = json!(tension);
        let arc = c.ok("jam_context", brief.clone());
        plans.push(arc["result"]["direction"]["plan"].clone());
    }
    let staged=c.ok("jam_submit",json!({"head":initial["head"],"tip":initial["tip"],"first":93,"last":96,"batch_id":"options","plans":plans}));
    let next = Project(p.0.join("review"));
    next.history(&["import", staged["result"]["file"].as_str().unwrap()]);
    let mut c = next.jam();
    let pins = c.ok("jam_history", json!({}));
    let source = |index: usize, first: usize| {
        let item = &pins["result"]["entries"][index]["event"]["plan"];
        assert!(
            item["scenes"]
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s["first"] == first)
        );
        json!({"proposal":item["id"],"first":first})
    };
    let plan = json!({"operation_id":"combine","note":"Hear the two scenes meet.","splice":[source(0,93),source(1,97)]});
    let mut args = json!({"head":pins["head"],"tip":pins["tip"],"first":93,"last":96,"plan":plan});
    let response = c.ok("jam_rehearse", args.clone());
    let idea = &response["result"]["plans"][0];
    assert_eq!(idea["impact"]["sources"], plan["splice"]);
    let joins = &idea["transitions"];
    assert_eq!(joins.as_array().unwrap().len(), 3);
    assert_eq!(joins[1]["from"], 96);
    assert_eq!(joins[1]["to"], 97);
    assert!(joins[1]["last_step"].as_str().unwrap().ends_with('>'));
    assert_eq!(joins[1]["incoming_dials"].as_array().unwrap().len(), 5);
    args["plan"]["splice"][1]["first"] = json!(98);
    c.reject("jam_rehearse", args);
    let mut send = json!({"head":pins["head"],"tip":initial["tip"],"first":93,"last":96,"plans":[plan],"batch_id":"merge"});
    c.reject("jam_submit", send.clone());
    send["tip"] = pins["tip"].clone();
    let sent = c.ok("jam_submit", send);
    assert_eq!(sent["result"]["plans"][0]["transitions"], *joins);
    assert_eq!(c.ok("jam_history", json!({})), pins);
    let h =
        History::from_bundle(&fs::read(sent["result"]["file"].as_str().unwrap()).unwrap()).unwrap();
    assert_eq!(h.head(), h.initial());
    assert_eq!(h.records().len(), 3);
}

#[test]
fn personalities_change_both_the_phrase_and_the_contour_without_staging() {
    let p = Project::song("personalities", false);
    let mut c = p.jam();
    let before = c.ok("jam_history", json!({}));
    let mut edits = Vec::new();
    let mut contours = Vec::new();
    for style in ["hypnotic", "industrial", "psychedelic", "peak_time"] {
        let args = json!({"first":49,"last":56,"personality":style});
        let view = c.ok("jam_context", args.clone());
        assert_eq!(view, c.ok("jam_context", args));
        let draft = &view["result"]["personality"];
        for field in ["name", "phrasing", "articulation", "tension"] {
            assert!(
                draft["profile"][field]
                    .as_str()
                    .is_some_and(|s| !s.is_empty())
            );
        }
        let plan = &draft["plan"];
        let cells = plan["edits"].as_array().unwrap();
        assert!((1..=16).contains(&cells.len()));
        assert!(
            cells
                .iter()
                .all(|e| (49..=56).contains(&e["bar"].as_u64().unwrap()))
        );
        let target = plan["target"].as_array().unwrap();
        assert_eq!(target.len(), 5);
        assert!(target.iter().all(Value::is_number));
        // Compare the actual music independently of style labels and operation IDs.
        assert!(!edits.contains(cells));
        let contour = (plan["curve"].clone(), target.clone());
        assert!(!contours.contains(&contour));
        edits.push(cells.clone());
        contours.push(contour);
        if style == "psychedelic" {
            let heard = c.ok(
                "jam_rehearse",
                json!({
                    "head":view["head"],"tip":view["tip"],"first":49,"last":56,"plan":plan
                }),
            );
            assert_eq!(heard["result"]["plans"][0]["live_notes"], true);
        }
    }
    assert_eq!(before, c.ok("jam_history", json!({})));
    assert!(!p.0.join("agent-output").exists());
}

#[test]
fn personality_requires_one_brief_on_the_active_unlocked_song() {
    let p = Project::song("personality-guards", false);
    let mut c = p.jam();
    let args = json!({"first":49,"last":56,"personality":"industrial"});
    for (field, value) in [
        ("personality", json!("unknown")),
        ("gesture", json!("rise")),
        ("direction", direction_request()["direction"].clone()),
        ("branches", json!(true)),
        ("merge", json!(["one", "two"])),
    ] {
        let mut mixed = args.clone();
        mixed[field] = value;
        c.reject("jam_context", mixed);
    }
    let before = c.ok("jam_history", json!({}));
    let old = before["head"].as_str().unwrap();
    // The restored score is musically identical but has a new version ID.
    p.history(&[
        "restore", old, "--id", "back", "--actor", "dj", "--expect", old,
    ]);
    let mut stale = args.clone();
    stale["at"] = json!(old);
    c.reject("jam_context", stale);
    c.ok("jam_context", args.clone());
    p.switch("kill");
    c.reject("jam_context", args.clone());
    Project::song("locked-personality", true)
        .jam()
        .reject("jam_context", args);
}

#[test]
fn evolution_is_one_pinned_review_covering_eight_scenes() {
    let p = Project::song("evolution", false);
    let mut c = p.jam();
    let before = c.ok("jam_history", json!({}));
    let args = json!({"first":49,"last":52,"evolution":{
        "from":"hypnotic","via":"psychedelic","to":"peak_time","motif":50,"length":2}});
    let view = c.ok("jam_context", args.clone());
    assert_eq!(view, c.ok("jam_context", args.clone()));
    let draft = &view["result"]["evolution"];
    assert_eq!(draft["span"], json!([49, 80]));
    assert_eq!(draft["motif_returns"], json!([65, 79]));
    let mut rehearse =
        json!({"head":view["head"],"tip":view["tip"],"first":49,"last":52,"plan":draft["plan"]});
    let heard = c.ok("jam_rehearse", rehearse.clone());
    let plan = &heard["result"]["plans"][0];
    assert_eq!(plan["impact"]["scenes"], draft["scenes"]);
    assert_eq!(plan["other_scenes"].as_array().unwrap().len(), 7);
    assert_eq!(plan["other_scenes"][2]["role"], "breakdown");
    let joins = plan["transitions"].as_array().unwrap();
    assert_eq!(joins.len(), 9);
    for join in &joins[1..8] {
        assert_eq!(join["outgoing_dials"], join["incoming_dials"]);
    }
    assert_eq!(before, c.ok("jam_history", json!({})));
    assert!(!p.0.join("agent-output").exists());
    rehearse["plan"]["evolution"]["length"] = json!(3);
    c.reject("jam_rehearse", rehearse);
    let mut submit = json!({"head":view["head"],"tip":"stale","first":49,"last":52,
                         "plans":[draft["plan"]],"batch_id":"Arc"});
    c.reject("jam_submit", submit.clone());
    submit["tip"] = view["tip"].clone();
    let sent = c.ok("jam_submit", submit);
    assert_eq!(before, c.ok("jam_history", json!({})));
    let staged = &sent["result"]["plans"][0];
    assert_eq!(staged["impact"], plan["impact"]);
    let bundle = fs::read(sent["result"]["file"].as_str().unwrap()).unwrap();
    let h = History::from_bundle(&bundle).unwrap();
    assert_eq!(h.head(), h.initial());
    assert_eq!(h.records().len(), 1);
    assert!(h.decision(staged["proposal"].as_str().unwrap()).is_none());
    for (k, v) in [
        ("personality", json!("peak_time")),
        ("respond_to", json!(41)),
        ("direction", direction_request()["direction"].clone()),
        ("first", json!(51)),
        ("branches", json!(true)),
        ("gesture", json!("rise")),
        ("merge", json!(["A", "B"])),
    ] {
        let mut bad = args.clone();
        bad[k] = v;
        c.reject("jam_context", bad);
    }
    p.switch("kill");
    c.reject("jam_context", args.clone());
    Project::song("locked-evolution", true)
        .jam()
        .reject("jam_context", args);
}

#[cfg(feature = "arrangement")]
#[test]
fn saved_performance_choices_are_read_only_and_scoped_to_requested_memory() {
    use acid_pal::history::Source;
    let source = Source::file(SONG.into()).unwrap();
    let mut h = History::new([39; 16], source).unwrap();
    let take = json!({"format":"acid-pal/studio-take/1", "score":serde_json::from_str::<Value>(SONG).unwrap(),
        "rate":48000,"wave":"saw","stop_frame":null,"moves":[]});
    let session = json!({"format":"acid-pal/chain-project/1","name":"Preset", "score":SONG,
        "take":take.to_string(),"alternate":null,"phrase":null,"review":null,"sideB":false,
        "bar":4,"first":4,"last":8,"step":1,"lane":0,"seed":303,"pattern":2,
        "held":[null,null,null,null,null],"curve":"linear","eco":false,"small":false});
    for bar in [4, 8] {
        h.append(Request {
            expected: h.head().into(),
            actor: "operator".into(),
            operation_id: format!("keep-{bar}"),
            action: Action::Moment {
                first: bar,
                last: bar,
                document: (bar == 4).then(|| session.to_string()),
            },
        })
        .unwrap();
    }
    let p = Project(std::env::temp_dir().join(format!("acid-pick-{}", std::process::id())));
    let input = p.0.with_extension("json");
    fs::write(&input, h.bundle().unwrap()).unwrap();
    p.history(&["import", input.to_str().unwrap()]);
    fs::remove_file(input).unwrap();
    let a = &h.records()[0].id;
    let b = &h.records()[1].id;
    let mut c = p.jam();
    let args = json!({"first":1,"last":8,"memory":true});
    assert!(c.ok("jam_context", args.clone())["result"]["memory"]["favourite"].is_null());
    let decide = |choice: &str, tip: &str| {
        p.history(&[
            "prefer",
            a,
            b,
            choice,
            "--expect",
            h.head(),
            "--tip",
            tip,
            "--id",
            choice,
            "--actor",
            "operator",
        ])
    };
    let receipt = decide("b", h.tip());
    let ctx = c.ok("jam_context", args.clone());
    assert_eq!(ctx["head"], h.head());
    assert_eq!(ctx["tip"], receipt["id"]);
    let pick = &ctx["result"]["memory"]["favourite"];
    assert_eq!(ctx["result"]["memory"]["motifs"], json!([pick]));
    assert_eq!(pick["version"], b.as_str());
    assert_eq!(pick["bar"], 8);
    assert_eq!(pick["steps"], json!(h.current().patterns()[2].steps));
    let other = c.ok(
        "jam_context",
        json!({"first":1,"last":8,"memory":true,"reviewer":"other"}),
    );
    assert!(other["result"]["memory"]["favourite"].is_null());
    assert_eq!(other["result"]["memory"]["motifs"], json!([]));
    assert!(c.ok("jam_context", json!({"first":1,"last":8}))["result"]["memory"].is_null());
    let log = c.ok("jam_history", json!({}));
    assert_eq!(
        log["result"]["entries"][0]["event"]["preferred"],
        b.as_str()
    );
    assert!(!log.to_string().contains("studio-take"));
    assert_eq!(c.tool("jam_prefer", json!({}))["error"]["code"], -32602);
    decide("clear", receipt["id"].as_str().unwrap());
    let cleared = c.ok("jam_context", args);
    assert!(cleared["result"]["memory"]["favourite"].is_null());
    assert_eq!(cleared["result"]["memory"]["motifs"], json!([]));
}
