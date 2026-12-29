use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Output},
};

const LINE: &str = "compositions/ap-001/line.json";

struct Session(PathBuf);

impl Session {
    fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("acid-pal-{name}-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        Self(dir)
    }

    fn cli(&self) -> Command {
        let mut cmd = Command::new(env!("CARGO_BIN_EXE_acid-pal"));
        cmd.arg("branch").arg(self.0.join("project"));
        cmd
    }

    fn run(&self, args: &[&str]) -> String {
        success(self.cli().args(args).output().unwrap())
    }

    fn output(&self, branch: &str, file: &str) -> PathBuf {
        let path = self.0.join(file);
        success(
            self.cli()
                .args(["export", branch])
                .arg(&path)
                .output()
                .unwrap(),
        );
        path
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

fn success(result: Output) -> String {
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    String::from_utf8(result.stdout).unwrap()
}

fn read(path: impl AsRef<Path>) -> Vec<u8> {
    fs::read(path).unwrap()
}

#[test]
fn project_reopens_with_no_dependency_on_original_and_only_approved_merges_advance() {
    let s = Session::new("history");
    let input = s.0.join("original.json");
    fs::copy(LINE, &input).unwrap();
    success(s.cli().arg("init").arg(&input).output().unwrap());
    assert_eq!(read(&input), read(s.0.join("project/base.json")));
    fs::rename(input, s.0.join("moved.json")).unwrap();
    assert!(
        !s.cli()
            .args(["init", LINE])
            .output()
            .unwrap()
            .status
            .success()
    );
    s.run(&["fork", "variation", "--expect", "0"]);
    let reserved = s.0.join("project/history/00000002.json");
    assert!(
        !s.cli()
            .args(["export", "main"])
            .arg(&reserved)
            .output()
            .unwrap()
            .status
            .success()
    );
    assert!(!reserved.exists());
    let first = s.run(&["log"]);
    let edit = ["transform", "variation", "--expect", "0", "--pattern", "2"];
    let change = ["mutate", "--seed", "303", "--amount", "35"];
    assert!(
        s.run(&[&edit[..], &["--preview"], &change].concat())
            .contains("pattern=2 bars=[2]")
    );
    assert_eq!(s.run(&["log"]), first);
    s.run(&[&edit[..], &change].concat());
    let diff: Value =
        serde_json::from_str(&s.run(&["diff", "main", "variation", "--json"])).unwrap();
    assert_eq!(diff["patterns"][0]["bars"], json!([2]));
    assert_eq!(diff["to_revision"], 1);
    let take = s.output("variation", "variation.json");
    let direct = s.0.join("direct.json");
    success(
        Command::new(env!("CARGO_BIN_EXE_acid-pal"))
            .args(["transform", LINE])
            .arg(&direct)
            .args(&edit[2..])
            .args(change)
            .output()
            .unwrap(),
    );
    assert_eq!(read(&take), read(&direct));
    let base = s.output("main", "canonical.json");
    let before = s.run(&["log"]);
    let merge = ["merge", "variation", "--expect", "0", "--source-rev", "1"];
    assert!(s.run(&merge).contains("--approve"));
    assert_eq!(s.run(&["log"]), before);
    assert_eq!(read(s.output("main", "preview.json")), read(&base));
    assert!(
        !s.cli()
            .args(edit)
            .args(change)
            .output()
            .unwrap()
            .status
            .success()
    );
    assert_eq!(s.run(&["log"]), before);
    success(s.cli().args(merge).arg("--approve").output().unwrap());
    assert_eq!(read(s.output("main", "merged.json")), read(&take));
    s.run(&["revert", "main", "--expect", "1", "--to", "0"]);
    let export = s.0.join("past.json");
    success(
        s.cli()
            .args(["export", "main", "--revision", "1"])
            .arg(&export)
            .output()
            .unwrap(),
    );
    assert_eq!(read(&export), read(&take));
    assert!(
        !s.cli()
            .args(["export", "main"])
            .arg(&export)
            .output()
            .unwrap()
            .status
            .success()
    );
    assert_eq!(read(&export), read(&take));
    let history = s.run(&["log"]);
    assert_eq!(history.lines().count(), 4);
    assert!(history.contains("\"seed\":303"));
    let branch = s.0.join("branch.wav");
    let expected = s.0.join("direct.wav");
    success(
        s.cli()
            .args(["render", "main"])
            .arg(&branch)
            .arg("--evolution")
            .output()
            .unwrap(),
    );
    success(
        Command::new(env!("CARGO_BIN_EXE_acid-pal"))
            .args(["render", LINE])
            .arg(&expected)
            .arg("--evolution")
            .output()
            .unwrap(),
    );
    assert_eq!(read(branch), read(expected));
    assert_eq!(read(s.0.join("project/base.json")), read(LINE));
}

#[test]
fn competing_writers_cannot_overwrite_an_accepted_edit_and_bad_history_is_rejected() {
    use std::process::Stdio;
    let s = Session::new("concurrent");
    s.run(&["init", LINE]);
    s.run(&["fork", "ideas", "--expect", "0"]);
    let writers = ["-7", "5"].map(|semitones| {
        s.cli()
            .args([
                "transform",
                "ideas",
                "--expect",
                "0",
                "--pattern",
                "1",
                "transpose",
                semitones,
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap()
    });
    let results = writers.map(|c| c.wait_with_output().unwrap());
    assert_eq!(results.iter().filter(|r| r.status.success()).count(), 1);
    let log = s.run(&["log"]);
    let accepted: Value = serde_json::from_str(log.lines().nth(1).unwrap()).unwrap();
    assert_eq!(accepted["id"], 2);
    let amount = if results[0].status.success() { -7 } else { 5 };
    assert_eq!(
        accepted["operation"]["action"]["change"]["semitones"],
        amount
    );
    assert_eq!(log.lines().count(), 2);
    let history = s.0.join("project/history");
    let next = history.join("00000003.json");
    fs::write(&next, read(history.join("00000002.json"))).unwrap();
    assert!(!s.cli().arg("list").output().unwrap().status.success());
    fs::write(&next, b"{").unwrap();
    assert!(!s.cli().arg("list").output().unwrap().status.success());
    fs::rename(&next, history.join("00000004.json")).unwrap();
    assert!(!s.cli().arg("list").output().unwrap().status.success());
}
