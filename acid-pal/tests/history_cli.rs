use serde_json::{Value, json};
use std::{
    fs,
    path::PathBuf,
    process::{Command, Output, Stdio},
};

const LINE: &str = include_str!("../compositions/ap-001/line.json");

struct Session(PathBuf);

impl Session {
    fn new(name: &str) -> Self {
        let path =
            std::env::temp_dir().join(format!("acid-pal-song-{name}-{}", std::process::id()));
        fs::create_dir(&path).unwrap();
        fs::write(path.join("line.json"), LINE).unwrap();
        Self(path)
    }

    fn cli(&self) -> Command {
        let mut cmd = Command::new(env!("CARGO_BIN_EXE_acid-pal"));
        cmd.current_dir(&self.0);
        cmd
    }

    fn history(&self, args: &[&str]) -> Command {
        let mut cmd = self.cli();
        cmd.args(["history", "song"]).args(args);
        cmd
    }

    fn json(&self, args: &[&str]) -> Value {
        serde_json::from_slice(&ok(self.history(args).output().unwrap())).unwrap()
    }

    fn reject(&self, args: &[&str]) {
        let result = self.history(args).output().unwrap();
        assert!(!result.status.success(), "{args:?}");
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

fn ok(output: Output) -> Vec<u8> {
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    output.stdout
}

#[test]
fn competing_edits_and_retries_publish_exactly_once() {
    let dir = Session::new("race");
    let info = dir.json(&["init", "line.json"]);
    let head = info["head"].as_str().unwrap();
    let mut children = Vec::new();
    for tempo in ["143", "144"] {
        let name = format!("{tempo}.json");
        fs::write(
            dir.0.join(&name),
            format!(r#"{{"op":"setup","bpm":{tempo},"swing":50,"wave":"square"}}"#),
        )
        .unwrap();
        let process = dir
            .history(&[
                "edit", &name, "--expect", head, "--actor", "producer", "--id", tempo,
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        children.push((tempo, process));
    }
    let mut winners = Vec::new();
    for (tempo, process) in children {
        let output = process.wait_with_output().unwrap();
        if output.status.success() {
            winners.push(tempo);
        } else {
            let error = String::from_utf8(output.stderr).unwrap();
            assert!(
                error.contains("stale") || error.contains("concurrent"),
                "{error}"
            );
        }
    }
    assert_eq!(winners.len(), 1);
    let winner = winners[0];
    let path = format!("{winner}.json");
    let retry = dir.json(&[
        "edit", &path, "--expect", head, "--actor", "producer", "--id", winner,
    ]);
    assert_eq!(retry["retry"], true);
    let info = dir.json(&["status"]);
    assert_eq!(info["changes"], 1);
    assert_eq!(info["head"], retry["id"]);
    assert_ne!(info["head"], head);
    dir.reject(&[
        "checkpoint",
        "before",
        "--expect",
        head,
        "--actor",
        "producer",
        "--id",
        "old",
    ]);
    dir.reject(&[
        "checkpoint",
        "before",
        "--expect",
        head,
        "--actor",
        "producer",
        "--id",
        winner,
    ]);
    assert_eq!(dir.json(&["status"]), info);
}

#[test]
fn checkpoints_and_exports_are_non_destructive_and_replay_rejects_gaps() {
    let dir = Session::new("disk");
    let init = dir.json(&["init", "line.json"]);
    let head = init["head"].as_str().unwrap();
    dir.reject(&["init", "line.json"]);
    dir.json(&[
        "checkpoint",
        "opening",
        "--expect",
        head,
        "--actor",
        "me",
        "--id",
        "label",
    ]);
    dir.reject(&[
        "checkpoint",
        "opening",
        "--expect",
        head,
        "--actor",
        "me",
        "--id",
        "two",
    ]);
    dir.reject(&[
        "checkpoint",
        "../path",
        "--expect",
        head,
        "--actor",
        "me",
        "--id",
        "two",
    ]);
    fs::write(
        dir.0.join("edit.json"),
        r#"{"op":"vary","pattern":1,"seed":303}"#,
    )
    .unwrap();
    let changed = dir.json(&[
        "edit",
        "edit.json",
        "--expect",
        head,
        "--actor",
        "me",
        "--id",
        "two",
    ]);
    dir.json(&[
        "restore",
        "opening",
        "--expect",
        changed["head"].as_str().unwrap(),
        "--actor",
        "me",
        "--id",
        "three",
    ]);
    dir.reject(&["export", "line.json"]);
    dir.reject(&["export", "song/changes/00000004.json"]);
    dir.reject(&["export", "song/project.json"]);
    ok(dir.history(&["export", "saved.json"]).output().unwrap());
    assert_eq!(
        fs::read_to_string(dir.0.join("saved.json")).unwrap().trim(),
        acid_pal::score::Score::parse(LINE).unwrap().json().unwrap()
    );
    let log = ok(dir.history(&["log"]).output().unwrap());
    assert_eq!(String::from_utf8(log).unwrap().lines().count(), 3);
    let second = dir.0.join("song/changes/00000002.json");
    let old = dir.0.join("second.json");
    fs::rename(&second, &old).unwrap();
    dir.reject(&["status"]);
    fs::write(&second, "{}").unwrap();
    dir.reject(&["status"]);
    fs::copy(&old, &second).unwrap();
    assert_eq!(dir.json(&["status"])["changes"], 3);
}

#[test]
fn legacy_journal_import_is_independent_and_preserves_every_original_byte() {
    let dir = Session::new("legacy");
    ok(dir
        .cli()
        .args(["branch", "legacy", "init", "line.json"])
        .output()
        .unwrap());
    let human = json!({"version":1,"id":1,
        "operation":{"branch":"main","expected":0,"action":{"kind":"fork","name":"Human"}}});
    let agent = json!({"version":2,"id":2,
        "operation":{"branch":"main","expected":0,"action":{"kind":"fork","name":"Idea"}},
        "agent":{"actor":"director","operation_id":"fork"}});
    let edit = json!({"version":2,"id":3,
        "operation":{"branch":"Idea","expected":0,"action":{"kind":"transform","pattern":1,
            "change":{"kind":"reverse"}}},
        "agent":{"actor":"director","operation_id":"flip","note":"Reverse note spans."}});
    let records = [human, agent, edit];
    for (i, record) in records.iter().enumerate() {
        fs::write(
            dir.0.join(format!("legacy/history/{:08}.json", i + 1)),
            format!(" {record} \n"),
        )
        .unwrap();
    }
    let info = dir.json(&["init", "legacy", "--branch", "Idea"]);
    assert_eq!(info["revision"], "1");
    assert_eq!(info["changes"], 0);
    assert_eq!(info["proposals"], json!([]));
    fs::rename(dir.0.join("legacy"), dir.0.join("archived")).unwrap();
    ok(dir
        .history(&["export", "recovered", "--branches"])
        .output()
        .unwrap());
    for name in [
        "base.json",
        "history/00000001.json",
        "history/00000002.json",
        "history/00000003.json",
    ] {
        assert_eq!(
            fs::read(dir.0.join("archived").join(name)).unwrap(),
            fs::read(dir.0.join("recovered").join(name)).unwrap()
        );
    }
    ok(dir
        .cli()
        .args(["branch", "recovered", "export", "Idea", "replay.json"])
        .output()
        .unwrap());
    ok(dir.history(&["export", "selected.json"]).output().unwrap());
    assert_eq!(
        fs::read(dir.0.join("selected.json")).unwrap(),
        fs::read(dir.0.join("replay.json")).unwrap()
    );
    dir.reject(&["export", "recovered", "--branches"]);
    fs::write(dir.0.join("recovered/history/00000002.json"), "{}").unwrap();
    assert!(
        !dir.cli()
            .args(["history", "bad", "init", "recovered"])
            .output()
            .unwrap()
            .status
            .success()
    );
    assert!(!dir.0.join("bad").exists());
}

#[test]
fn exported_bundles_reopen_in_a_new_directory_without_overwriting_existing_history() {
    let dir = Session::new("bundle");
    let init = dir.json(&["init", "line.json"]);
    let head = init["head"].as_str().unwrap();
    dir.json(&[
        "checkpoint",
        "before",
        "--expect",
        head,
        "--actor",
        "me",
        "--id",
        "label",
    ]);
    ok(dir
        .history(&["export", "song.history.json", "--bundle"])
        .output()
        .unwrap());
    dir.reject(&["import", "song.history.json"]);
    let new_dir = ok(dir
        .cli()
        .args(["history", "copy", "import", "song.history.json"])
        .output()
        .unwrap());
    assert_eq!(
        serde_json::from_slice::<Value>(&new_dir).unwrap(),
        dir.json(&["status"])
    );
    ok(dir
        .cli()
        .args([
            "history",
            "copy",
            "export",
            "second.history.json",
            "--bundle",
        ])
        .output()
        .unwrap());
    assert_eq!(
        fs::read(dir.0.join("song.history.json")).unwrap(),
        fs::read(dir.0.join("second.history.json")).unwrap()
    );
    fs::write(dir.0.join("bad.json"), "{}").unwrap();
    assert!(
        !dir.cli()
            .args(["history", "unused", "import", "bad.json"])
            .output()
            .unwrap()
            .status
            .success()
    );
    assert!(!dir.0.join("unused").exists());
}

#[test]
fn returning_review_requires_actual_ancestry_even_at_identical_song_head() {
    let dir = Session::new("return");
    let info = dir.json(&["init", "line.json"]);
    let head = info["head"].as_str().unwrap();
    let export = |project: &str, file: &str| {
        ok(dir
            .cli()
            .args(["history", project, "export", file, "--bundle"])
            .output()
            .unwrap());
    };
    let mark = |project: &str, name: &str| {
        ok(dir
            .cli()
            .args([
                "history",
                project,
                "checkpoint",
                name,
                "--expect",
                head,
                "--actor",
                "dj",
                "--id",
                name,
            ])
            .output()
            .unwrap());
    };
    export("song", "root.json");
    ok(dir
        .cli()
        .args(["history", "other", "import", "root.json"])
        .output()
        .unwrap());
    mark("song", "start");
    export("song", "sent.json");
    mark("other", "different");
    mark("other", "longer");
    export("other", "sibling.json");
    let returned = |file: &str| {
        dir.cli()
            .args(["history", "next", "import", file, "--after", "sent.json"])
            .output()
            .unwrap()
    };
    for file in ["root.json", "sibling.json", "sent.json"] {
        assert!(!returned(file).status.success());
        assert!(!dir.0.join("next").exists());
    }
    mark("song", "reviewed");
    export("song", "received.json");
    let status: Value = serde_json::from_slice(&ok(returned("received.json"))).unwrap();
    assert_eq!(status["head"], head);
    assert_eq!(status["changes"], 2);
    export("next", "verified.json");
    assert_eq!(
        fs::read(dir.0.join("verified.json")).unwrap(),
        fs::read(dir.0.join("received.json")).unwrap()
    );
}
