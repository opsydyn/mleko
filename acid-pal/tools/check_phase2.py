"""Rebuild the offline Phase 2 workflow in a new directory. No device I/O."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
PAL = ROOT / "target/release/acid-pal"
PACKET = "review-9-3-6-9.acid.json"
TAKES = ("glide", "lift", "punch")
ROUTES = {
    "Generic-Ch1": ["--channel", "1"],
    "T-8-Bass-Ch2": ["--profile", "t-8"],
    "S-1-Notes-Ch3": ["--profile", "s-1"],
    "S-1-With-CC-Ch3": ["--profile", "s-1", "--controls"],
    "Closed-Hat-Ch10": ["--profile", "t-8-rhythm", "--hit", "closed-hat"],
}


def pal(*args):
    return subprocess.check_output([PAL, *args], cwd=ROOT, text=True)


def reference(root, fixture):
    """Keep the original byte contract separate from new fixtures."""
    manifest = ROOT / "tests" / (fixture + ".sha256")
    total = 0
    entries = manifest.read_text().splitlines()
    for row in entries:
        digest, name = row.split("  ", 1)
        data = (root / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"{fixture} byte mismatch in {name}")
        total += len(data)
    return {"manifest": manifest.name, "files": len(entries), "bytes": total}


def branches(root):
    """Recreate the original two-bar three-way merge, including its preview."""
    project = root / "branches"
    (root / "scores").mkdir(parents=True)
    (root / "raw").mkdir()
    pal("branch", project, "init", "compositions/ap-001/line.json")
    for operation in (
        "fork turn --expect 0",
        "transform turn --expect 0 --pattern 1 reverse",
        "fork pulse --expect 0",
        "transform pulse --expect 0 --pattern 2 rotate -4",
        "transform pulse --expect 1 --pattern 2 accents 5 --offset 1",
        "transform pulse --expect 2 --pattern 2 mutate --seed 303 --amount 25",
        "fork combined --from turn --expect 1",
        "merge pulse --into combined --expect 1 --source-rev 3",
        "merge pulse --into combined --expect 1 --source-rev 3 --approve",
    ):
        pal("branch", project, *operation.split())
    for name in ("main", "turn", "pulse", "combined"):
        pal("branch", project, "export", name, root / "scores" / (name + ".json"))
        pal("branch", project, "render", name, root / "raw" / (name + ".wav"),
            "--evolution", "--loops", "2")
    return reference(root, "branches-v1")


def routes(out, score, label, browser_midi):
    for folder, args in ROUTES.items():
        file = out / "MIDI" / folder / (label + ".mid")
        file.parent.mkdir(parents=True, exist_ok=True)
        pal("midi", "export", score, file, *args)
        if folder == "Generic-Ch1":
            assert file.read_bytes() == browser_midi, label
    # Both rhythm profiles map a closed hat to 42 on channel 10.
    tr6s = score.with_suffix(".tr6s.mid")
    pal("midi", "export", score, tr6s, "--profile", "tr-6s", "--hit", "closed-hat")
    assert tr6s.read_bytes() == (out / "MIDI/Closed-Hat-Ch10" / (label + ".mid")).read_bytes()


def replay(out, index, name):
    """Only import the fixed journal paths. Rebuild A, approve B and undo on a private copy."""
    studio = out / "studio/agent"
    raw = out / "branches/agent-output"
    project = out / "replay" / name
    history = project / "history"
    history.mkdir(parents=True)

    def branch(*args):
        return pal("branch", project, *args)

    def render(label, source, expected):
        score = project / (label + ".json")
        wav = project / (label + ".wav")
        branch("export", "main", score)
        assert score.read_bytes() == expected, label
        branch("render", "main", wav, "--evolution")
        assert wav.read_bytes() == (raw / f"audio-9-{source}.wav").read_bytes(), label
        return score

    with ZipFile(studio / (name + ".zip")) as preview:
        journal = ["base.json", *(f"history/{i:08}.json" for i in range(1, 10))]
        for path in journal:
            data = preview.read("branches/" + path)
            assert data == (out / "branches" / path).read_bytes(), path
            (project / path).write_bytes(data)
        meta = json.loads(preview.read("comparison.json"))
        delta = json.loads(branch("diff", "main", name, "--json"))
        assert delta["patterns"] == meta["changes"], name
        merge = ["merge", name, "--expect", "0", "--source-rev", "2"]
        branch(*merge)
        assert len(list(history.iterdir())) == 9
        original = preview.read("scores/main.json")
        if index == 1:
            score = render("A-Main", 0, original)
            routes(out, score, "A-Main", preview.read("A-main.mid"))
            plan = json.loads(pal("midi", "plan", score, "--profile", "s-1", "--controls", "--clock"))
            assert (plan["messages"], plan["clocks"], plan["controllers"]) == (4962, 3456, 722)
            assert plan["note_ons"] == plan["note_offs"] == 391

        branch(*merge, "--approve")
        label = f"B{index}-{name.title()}"
        score = render(label, index * 3, preview.read("scores/preview.json"))
        routes(out, score, label, preview.read("B-preview.mid"))
        # A stale approval cannot add another commit, even if resubmitted verbatim.
        stale = subprocess.run([PAL, "branch", project, *merge, "--approve"], cwd=ROOT,
                               capture_output=True, text=True)
        assert stale.returncode != 0 and "expected revision 0, found 1" in stale.stderr, stale.stderr
        assert len(list(history.iterdir())) == 10
        branch("revert", "main", "--expect", "1", "--to", "0")
        restored = project / "restored.json"
        branch("export", "main", restored)
        assert json.loads(restored.read_bytes()) == dict(json.loads(original), revision=2)
        restored_midi = project / "restored.mid"
        pal("midi", "export", restored, restored_midi, "--channel", "1")
        assert restored_midi.read_bytes() == preview.read("A-main.mid")
        audio = project / "restored.wav"
        branch("render", "main", audio, "--evolution")
        assert audio.read_bytes() == (raw / "audio-9-0.wav").read_bytes()
    # The browser also made this decision in a disposable, muted test profile.
    if name == "punch":
        for i, stage in [(10, "approved-test"), (11, "undo-test")]:
            with ZipFile(studio / (stage + ".zip")) as saved:
                record = f"history/{i:08}.json"
                assert (project / record).read_bytes() == saved.read("branches/" + record)
                expected = score if i == 10 else restored
                assert saved.read("scores/main.json") == expected.read_bytes()
    return {"take": name, "changed_bars": [b for c in meta["changes"] for b in c["bars"]],
            "frames": meta["frames"], "loop_frames": meta["loop"]["end"] - meta["loop"]["first"],
            "target_lufs": meta["targetLUFS"], "loop_target_lufs": meta["loop"]["target"]}


def verify_review(out):
    heads = pal("branch", out / "branches", "list").splitlines()
    assert sorted(heads) == sorted(["branch=main revision=0", *(f"branch={n} revision=2" for n in TAKES)])
    assert len(list((out / "branches/history").iterdir())) == 9
    return dict(reference(out, "review-v1"), heads=heads, approval="awaiting_human_review")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="New directory for evidence and test projects")
    parser.add_argument("--jack", action="store_true", help="Compile JACK support and run its offline tests")
    args = parser.parse_args()
    if not __debug__ or os.environ.get("PYTHONOPTIMIZE"):
        parser.error("Tests require Python assertions. Remove -O and PYTHONOPTIMIZE.")
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=False)
    dist = out / "studio"
    env = dict(os.environ, ACID_PAL_DIST=str(dist), CARGO_TARGET_DIR=str(ROOT / "target"))
    report = {
        "offline": "running", "host": f"{platform.system()} {platform.machine()}",
        "reference_host": "Linux x86_64", "jack_build": args.jack, "checks": [],
        "outside_suite": ["xrun clearance at 512 frames or below", "Core Audio and CoreMIDI",
                          "physical synth and drum machines", "human listening and approval"],
    }

    def save():
        (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")

    def check(name, run):
        print(name, flush=True)
        item = {"name": name, "status": "running"}
        report["checks"].append(item)
        save()
        try:
            evidence = run()
            if evidence:
                item.update(evidence)
            item["status"] = "passed"
        except Exception as error:
            item.update(status="failed", error=str(error) or type(error).__name__)
            report["offline"] = "failed"
            raise
        finally:
            save()

    def command(name, *cmd, cwd=ROOT):
        def execute():
            path = out / (name + ".log")
            with path.open("w") as log:
                result = subprocess.run(cmd, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT)
            if result.returncode:
                print(path.read_text()[-2000:], file=sys.stderr)
                raise RuntimeError(f"Exit {result.returncode}. See {path.name}")
            evidence = {"log": path.name}
            if cmd[:2] == ("cargo", "test"):
                totals = re.findall(r"test result: ok\. (\d+) passed; 0 failed; (\d+) ignored", path.read_text())
                assert totals, "Missing Rust test results"
                evidence.update(passed=sum(int(p) for p, _ in totals), ignored=sum(int(i) for _, i in totals))
            return evidence
        check(name, execute)

    features = ["--all-features"] if args.jack else ["--features", "player,variations,live"]
    command("rust", "cargo", "test", "--release", "--locked", *features)
    command("portable-live", "cargo", "test", "--release", "--locked", "--features", "live", "--bin", "acid-pal")
    command("coreaudio-report-parser", sys.executable, "tools/test_coreaudio.py")
    command("offline-cli", "cargo", "build", "--release", "--locked")
    command("capture", PAL, "parity", "capture", out / "phase1")
    check("phase1", lambda: reference(out / "phase1", "parity-v1"))
    check("branch-replay", lambda: branches(out / "two-bar"))
    command("mcp", sys.executable, "tools/mcp_variations.py", out / "branches")
    command("player-wasm", "cargo", "rustc", "--locked", "--release", "--lib", "--target",
            "wasm32-unknown-unknown", "--features", "player", "--", "-C", "target-feature=+simd128")
    player = ROOT / "player"
    command("player-tests", "npm", "test", cwd=player)
    command("variations", "npm", "run", "variations", cwd=player)
    command("review", "node", "variations.mjs", "--review", out / "branches/agent-output" / PACKET, cwd=player)
    command("browser-variations", sys.executable, "check_variations.py", cwd=player)
    command("browser-review", sys.executable, "check_agent.py", cwd=player)
    command("starter-export", "node", "verify-variations.mjs", cwd=player)
    command("evolution-export", "node", "verify-variations.mjs", "--evolution", cwd=player)
    command("agent-export", "node", "verify-agent.mjs", out / "branches", cwd=player)
    for i, take in enumerate(TAKES, 1):
        check("native-" + take, lambda: replay(out, i, take))
    check("pending-review", lambda: verify_review(out))
    report["offline"] = "passed"
    save()
    print("Offline acceptance passed.", out / "report.json")


if __name__ == "__main__":
    main()
