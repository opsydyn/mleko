//! Exercise the actual stdio process, including restart and concurrent human changes.
use serde_json::{Value, json};
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
};

#[path = "mcp/jam.rs"]
mod jam;

const PAL: &str = env!("CARGO_BIN_EXE_acid-pal");
const LINE: &str = include_str!("../compositions/ap-001/line.json");
struct Project(PathBuf);

impl Project {
    fn new(test: &str) -> Self {
        let path = std::env::temp_dir().join(format!("acid-pal-mcp-{test}-{}", std::process::id()));
        fs::create_dir(&path).unwrap();
        fs::create_dir(path.join("history")).unwrap();
        fs::write(path.join("base.json"), LINE).unwrap();
        Self(path)
    }
    fn cli(&self, args: &[&str]) {
        let status = Command::new(PAL)
            .arg("branch")
            .arg(&self.0)
            .args(args)
            .stdout(Stdio::null())
            .status()
            .unwrap();
        assert!(status.success());
    }
    fn switch(&self, action: &str) {
        assert!(
            Command::new(PAL)
                .args(["mcp", action])
                .arg(&self.0)
                .status()
                .unwrap()
                .success()
        );
    }
    fn session(&self, actor: &str) -> Client {
        self.launch("serve", actor)
    }
    fn launch(&self, mode: &str, actor: &str) -> Client {
        let mut c = Command::new(PAL)
            .args(["mcp", mode])
            .arg(&self.0)
            .args(["--actor", actor])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        Client {
            input: Some(c.stdin.take().unwrap()),
            output: BufReader::new(c.stdout.take().unwrap()),
            child: c,
        }
    }
    fn ready(&self, actor: &str) -> Client {
        let mut client = self.session(actor);
        client.open();
        client
    }
}
impl Drop for Project {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}
struct Client {
    input: Option<ChildStdin>,
    output: BufReader<ChildStdout>,
    child: Child,
}
impl Drop for Client {
    fn drop(&mut self) {
        drop(self.input.take());
        let _ = self.child.wait();
    }
}
impl Client {
    fn send(&mut self, s: &str) {
        writeln!(self.input.as_mut().unwrap(), "{s}").unwrap();
    }
    fn next(&mut self) -> Value {
        let mut s = String::new();
        self.output.read_line(&mut s).unwrap();
        serde_json::from_str(&s).unwrap()
    }
    fn request(&mut self, method: &str, params: Value) -> Value {
        self.send(
            &json!({"jsonrpc":"2.0","id":"probe","method":method,"params":params}).to_string(),
        );
        let value = self.next();
        assert_eq!(value["id"], "probe");
        value
    }
    fn open(&mut self) {
        let init=self.request("initialize",json!({"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1"}}));
        assert_eq!(init["result"]["protocolVersion"], "2025-11-25");
        assert_eq!(
            self.request("tools/list", json!({}))["error"]["code"],
            -32002
        );
        self.send(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#);
    }
    fn tool(&mut self, name: &str, args: Value) -> Value {
        self.request("tools/call", json!({"name":name,"arguments":args}))
    }
    fn ok(&mut self, name: &str, args: Value) -> Value {
        let r = self.tool(name, args);
        assert_eq!(r["result"]["isError"], false, "{r}");
        let parsed: Value =
            serde_json::from_str(r["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
        assert_eq!(parsed, r["result"]["structuredContent"]);
        parsed
    }
    fn reject(&mut self, name: &str, args: Value) {
        let r = self.tool(name, args);
        assert_eq!(r["result"]["isError"], true, "{r}");
    }
}

fn fork() -> Value {
    json!({"name":"turn","operation_id":"new","expected":0})
}
fn edit(branch: &str) -> Value {
    json!({"branch":branch,"expected":0,"operation_id":"edit","pattern":1,
    "change":{"kind":"reverse"},"note":"Hear the reversed accents."})
}
fn submit() -> Value {
    json!({"expected":0,"proposals":[{"branch":"turn","revision":1}]})
}
fn audio() -> Value {
    json!({"branch":"turn","expected":1,"main_revision":0})
}

#[test]
fn protocol_bounds_discovery_and_no_writes_from_notifications() {
    let p = Project::new("rpc");
    let mut c = p.session("writer");
    c.send("oops");
    assert_eq!(c.next()["error"]["code"], -32700);
    c.send(&"x".repeat(70000));
    assert_eq!(c.next()["error"]["code"], -32600);
    assert_eq!(c.request("tools/list", json!({}))["error"]["code"], -32002);
    c.open();
    c.send(&json!({"jsonrpc":"2.0","method":"tools/call","params":{"name":"composition.fork","arguments":fork()}}).to_string());
    assert_eq!(c.request("ping", json!({}))["result"], json!({}));
    let list = c.request("tools/list", json!({}));
    let tools = list["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 11);
    assert!(
        tools
            .iter()
            .all(|t| t["inputSchema"]["additionalProperties"] == false)
    );
    for name in ["composition.merge", "performance.resume", "audio.play"] {
        assert_eq!(c.tool(name, json!({}))["error"]["code"], -32602);
    }
    let mut extra = fork();
    extra["actor"] = json!("other");
    c.reject("composition.fork", extra);
    c.reject(
        "composition.fork",
        json!({"name":"../bad","expected":0,"operation_id":"new"}),
    );
    c.reject("pattern.read", json!({"branch":"main","pattern":0}));
    assert_eq!(c.ok("studio.inspect", json!({}))["operations"], 0);
}

#[test]
fn persistent_idempotency_ownership_and_human_override() {
    let p = Project::new("ownership");
    p.cli(&["fork", "human", "--expect", "0"]);
    let mut c = p.ready("one");
    c.reject("pattern.transform", edit("main"));
    c.reject("pattern.transform", edit("human"));
    c.ok("composition.fork", fork());
    let mut other = p.ready("two");
    other.reject("pattern.transform", edit("turn"));
    let first = c.ok("pattern.transform", edit("turn"));
    drop(c);
    let mut c = p.ready("one");
    let retry = c.ok("pattern.transform", edit("turn"));
    assert_eq!(first["id"], retry["id"]);
    assert_eq!(retry["replayed"], true);
    let mut e = edit("turn");
    e["note"] = json!("A different intent");
    c.reject("pattern.transform", e.clone());
    e["operation_id"] = json!("second");
    c.reject("pattern.transform", e.clone());
    other.reject("composition.submit", submit());
    let mut stale = submit();
    stale["proposals"][0]["revision"] = json!(0);
    c.reject("composition.submit", stale);
    c.reject("composition.submit",json!({"expected":0,"proposals":[{"branch":"turn","revision":1},{"branch":"turn","revision":1}]}));
    assert_eq!(c.ok("studio.inspect", json!({}))["operations"], 3);
    p.cli(&[
        "transform",
        "turn",
        "--expect",
        "1",
        "--pattern",
        "2",
        "transpose",
        "2",
    ]);
    e["expected"] = json!(2);
    c.reject("pattern.transform", e);
    c.reject("composition.submit", submit());
    assert_eq!(c.ok("studio.inspect", json!({}))["operations"], 4);
}

#[test]
fn kill_survives_reconnect_and_never_locks_the_human_out() {
    let p = Project::new("override");
    let mut c = p.ready("one");
    c.ok("composition.fork", fork());
    p.switch("kill");
    c.reject("pattern.transform", edit("turn"));
    let mut d = p.ready("two");
    assert_eq!(d.ok("studio.inspect", json!({}))["agents_enabled"], false);
    d.reject(
        "audio.render",
        json!({"branch":"main","expected":0,"main_revision":0}),
    );
    p.cli(&["fork", "manual", "--expect", "0"]);
    p.switch("resume");
    c.ok("pattern.transform", edit("turn"));
    assert_eq!(d.ok("studio.inspect", json!({}))["operations"], 3);
    let locked = Project::new("locked");
    fs::write(
        locked.0.join("base.json"),
        LINE.replace("\"locked\": false", "\"locked\": true"),
    )
    .unwrap();
    let mut l = locked.ready("one");
    assert_eq!(l.ok("studio.inspect", json!({}))["locked"], true);
    l.reject("composition.fork", fork());
}

#[test]
fn handoff_is_an_unapproved_snapshot_and_raw_audio_matches_the_cli() {
    let p = Project::new("review");
    let mut c = p.ready("codex");
    c.ok("composition.fork", fork());
    c.ok("pattern.transform", edit("turn"));
    let d = c.ok("composition.diff", json!({"branch":"turn"}));
    assert_eq!(d["changes"][0]["bars"], json!([1]));
    let info = c.ok("audio.analyse", audio());
    assert!(info["file"].is_null());
    let mut with_path = audio();
    with_path["path"] = json!("elsewhere.wav");
    c.reject("audio.render", with_path);
    let render = c.ok("audio.render", audio());
    assert_eq!(render["peak"], info["peak"]);
    p.cli(&[
        "render",
        "turn",
        p.0.join("check.wav").to_str().unwrap(),
        "--loops",
        "2",
        "--evolution",
    ]);
    assert_eq!(
        fs::read(render["file"].as_str().unwrap()).unwrap(),
        fs::read(p.0.join("check.wav")).unwrap()
    );
    let published = c.ok("composition.submit", submit());
    assert_eq!(c.ok("composition.submit", submit()), published);
    let file = published["file"].as_str().unwrap();
    let snapshot: Value = serde_json::from_slice(&fs::read(file).unwrap()).unwrap();
    assert_eq!(snapshot["archive"]["history"].as_array().unwrap().len(), 2);
    assert_eq!(c.ok("studio.inspect", json!({}))["revision"], 0);
    fs::write(file, "occupied").unwrap();
    c.reject("composition.submit", submit());
    assert_eq!(fs::read_to_string(file).unwrap(), "occupied");
    p.cli(&[
        "merge",
        "turn",
        "--source-rev",
        "1",
        "--expect",
        "0",
        "--approve",
    ]);
    c.reject("audio.render", audio());
    c.reject("composition.submit", submit());
}

#[test]
fn arrangement_review_is_pinned_reproducible_and_cannot_write() {
    use acid_pal::score::{Score, proposal::Review};
    let project = Project::new("arrange");
    let a = Score::parse(LINE)
        .unwrap()
        .arrange(0, &[1; 8])
        .unwrap()
        .label(1, 1, 3, Some("Intro"))
        .unwrap()
        .label(2, 4, 8, Some("Return"))
        .unwrap();
    fs::write(project.0.join("base.json"), a.json().unwrap()).unwrap();
    let mut c = project.ready("director");
    let input = json!({"expected":3,"operation_id":"rise","first":4,"later":false,
        "contour":"rise","seed":303,"note":"Open up the return before the intro."});
    let tool = "arrangement.propose";
    let view = c.ok(tool, input.clone());
    assert_eq!(view, c.ok(tool, input.clone()));
    assert_eq!(view["review"]["actor"], "director");
    let packet = Review::parse(&view["review"].to_string()).unwrap();
    let b = packet.preview(&a, 3).unwrap();
    assert_eq!(b.revision(), 4);
    assert_eq!(b.sections()[0].name, "Return");
    assert!(packet.preview(&a, 2).is_err());
    let mut other: Value = serde_json::from_str(&a.json().unwrap()).unwrap();
    other["bpm"] = json!(136);
    assert!(
        packet
            .preview(&Score::parse(&other.to_string()).unwrap(), 3)
            .is_err()
    );
    let mut stale = input.clone();
    stale["expected"] = json!(2);
    c.reject(tool, stale);
    let mut malicious = input.clone();
    malicious["actor"] = json!("admin");
    c.reject(tool, malicious);
    project.switch("kill");
    c.reject(tool, input);
    let state = c.ok("studio.inspect", json!({}));
    assert_eq!(state["operations"], 0);
    assert_eq!(state["revision"], 3);
    assert_eq!(state["sections"][0]["name"], "Intro");
}

#[test]
fn short_section_review_inside_a_long_song_keeps_the_audio_budget() {
    let project = Project::new("long-song");
    let source = include_str!("../compositions/ap-001/the-harmonica.json");
    fs::write(project.0.join("base.json"), source).unwrap();
    let mut c = project.ready("director");
    let state = c.ok("studio.inspect", json!({}));
    let rev = state["revision"].as_u64().unwrap();
    assert_eq!(state["order"].as_array().unwrap().len(), 192);
    c.ok(
        "arrangement.propose",
        json!({"expected":rev,"operation_id":"dusk","first":17,"later":false,
          "contour":"retreat","seed":303,"note":"Let the opening arrive after the pulse."}),
    );
    c.reject(
        "audio.render",
        json!({"branch":"main","expected":rev,"main_revision":rev}),
    );
    c.reject(
        "audio.analyse",
        json!({"branch":"main","expected":rev,"main_revision":rev,"window":{"first":1,"last":192}}),
    );
    assert_eq!(c.ok("studio.inspect", json!({}))["operations"], 0);
    drop(c);
    let mut long: Value = serde_json::from_str(source).unwrap();
    long["sections"] =
        json!([{"name":"one","first":1,"last":96},{"name":"two","first":97,"last":192}]);
    fs::write(project.0.join("base.json"), long.to_string()).unwrap();
    project.ready("director").reject(
        "arrangement.propose",
        json!({"expected":rev,"operation_id":"long","first":1,
          "later":true,"contour":"rise","seed":303,"note":"Beyond the time limit."}),
    );
}

#[test]
fn long_song_windowed_fork_diff_audio_and_submission_are_pinned() {
    let project = Project::new("long-pattern");
    let source = include_str!("../compositions/ap-001/the-harmonica.json");
    fs::write(project.0.join("base.json"), source).unwrap();
    let mut c = project.ready("director");
    let uses = json!([81, 82, 83, 85, 86, 89, 90, 93, 97, 99]);
    assert_eq!(
        c.ok("pattern.read", json!({"branch":"main","pattern":13}))["bars"],
        uses
    );
    let fork = json!({"name":"solo","expected":66,"operation_id":"new"});
    c.ok("composition.fork", fork.clone());
    assert_eq!(c.ok("composition.fork", fork)["replayed"], true);
    let change = json!({"branch":"solo","expected":66,"operation_id":"octave","pattern":13,
        "change":{"kind":"transpose","semitones":12},"note":"Lift the recurring phrase one octave."});
    c.ok("pattern.transform", change.clone());
    assert_eq!(c.ok("pattern.transform", change)["replayed"], true);
    let diff = c.ok("composition.diff", json!({"branch":"solo"}));
    assert_eq!(diff["changes"][0]["bars"], uses);
    let audio =
        json!({"branch":"solo","expected":67,"main_revision":66,"window":{"first":80,"last":82}});
    let info = c.ok("audio.analyse", audio.clone());
    let render = c.ok("audio.render", audio.clone());
    assert_eq!(info["peak"], render["peak"]);
    assert_eq!(info["rms"], render["rms"]);
    let boundary = |bars: u64| (bars * 48000 * 240 + 71) / 142;
    assert_eq!(info["frames"], boundary(82) - boundary(79));
    assert_eq!(info["window"]["warmup"], boundary(79) - boundary(78));
    let reader = hound::WavReader::open(render["file"].as_str().unwrap()).unwrap();
    assert_eq!(u64::from(reader.duration()), boundary(82) - boundary(79));
    let mut stale = audio.clone();
    stale["expected"] = json!(66);
    c.reject("audio.render", stale);
    let mut submit = json!({"expected":66,"bar":81,"proposals":[{"branch":"solo","revision":67}]});
    let view = c.ok("composition.submit", submit.clone());
    assert_eq!(view["impact"]["affected"], uses);
    assert_eq!(view["frames"], info["frames"]);
    let file: Value =
        serde_json::from_slice(&fs::read(view["file"].as_str().unwrap()).unwrap()).unwrap();
    assert_eq!(file, view["review"]);
    let mut other = project.ready("guest");
    other.reject("composition.submit", submit.clone());
    submit["bar"] = json!(80);
    c.reject("composition.submit", submit.clone());
    submit["bar"] = json!(81);
    submit["proposals"][0]["revision"] = json!(66);
    c.reject("composition.submit", submit);
    let state = c.ok("studio.inspect", json!({}));
    assert_eq!(state["revision"], 66);
    assert_eq!(state["operations"], 2);
    project.switch("kill");
    c.reject("audio.analyse", audio);
    c.ok("composition.diff", json!({"branch":"solo"}));
}

#[test]
fn direct_song_proposals_are_bounded_unapproved_and_stoppable() {
    let project = Project::new("direct-song");
    let source = include_str!("../compositions/ap-001/the-harmonica.json");
    fs::write(project.0.join("base.json"), source).unwrap();
    let mut c = project.ready("writer");
    let propose = |change: Value| json!({"expected":66,"operation_id":"local","note":"Compare the pickup.","change":change});
    let request = propose(json!({"kind":"step","scope":"local","bar":81,"step":10,
       "value":{"note":{"pitch":50,"accent":true,"gate":8,"slide":false}}}));
    let view = c.ok("song.propose", request.clone());
    assert_eq!(view, c.ok("song.propose", request.clone()));
    assert_eq!(view["review"]["format"], "acid-pal/song-review/1");
    assert_eq!(view["status"], "awaiting_human_review");
    assert_eq!(view["impact"]["affected"], json!([81]));
    assert_eq!(view["impact"]["destination"], 21);
    assert_eq!(view["window"]["first"], 80);
    assert_eq!(view["window"]["last"], 82);
    for change in [
        json!({"kind":"transform","bar":81,"scope":"shared","change":{"kind":"rotate","steps":4}}),
        json!({"kind":"automation","first":81,"last":84,"curve":"smooth","target":[1550,0.94,0.45,285,0.93]}),
        json!({"kind":"pattern","scope":"local","bar":81,"steps":serde_json::from_str::<Value>(source).unwrap()["patterns"][0]["steps"]}),
    ] {
        c.ok("song.propose", propose(change));
    }
    let mut bad = request.clone();
    bad["change"]["step"] = json!(17);
    c.reject("song.propose", bad);
    c.reject("song.propose",propose(json!({"kind":"automation","first":1,"last":192,"curve":"linear","target":[100,null,null,null,null]})));
    let mut extra = request.clone();
    extra["actor"] = json!("admin");
    c.reject("song.propose", extra);
    assert_eq!(c.ok("studio.inspect", json!({}))["operations"], 0);
    project.switch("kill");
    c.reject("song.propose", request);
}
