"""Compare a cohort of pinned originals and retain its native/browser evidence."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from collections import Counter

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("presets", type=Path)
parser.add_argument("reference", type=Path)
parser.add_argument("output", type=Path, help="a new directory for this run")
parser.add_argument("--baseline", type=Path, default=root / "verification/classic/phat-held-sum/corpus.json")
parser.add_argument("--select", action="append", default=[], help="regex matching a preset name or previous diagnostic")
parser.add_argument("--full", action="store_true", help="compare all importable originals")
args = parser.parse_args()
patterns = [re.compile(p, re.I) for p in args.select]
presets, native, out = (p.resolve() for p in (args.presets, args.reference, args.output))
baseline = json.loads(args.baseline.read_text())
old = {r["name"]: r for r in baseline["rows"]}
env = dict(os.environ, MLEKO_TEXTURE_DIR=str(root / "packages/mleko/assets"), MLEKO_RGB_MASK="1")
env.pop("MLEKO_ALL_FRAMES", None)
env.pop("MLEKO_CORPUS_TIMING", None)


def run(*cmd, **kwargs):
    return subprocess.run(cmd, cwd=root, env=kwargs.pop("env", env), text=True, **kwargs)


def save(name, value):
    (out / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


scan = json.loads(run("bun", "verification/native/scan.ts", presets, stdout=subprocess.PIPE, check=True).stdout)
if {r["name"]: r["sha256"] for r in scan["rows"]} != {k: v["sha256"] for k, v in old.items()}:
    sys.exit("Preset bytes or membership differ from the baseline.")
for pattern in patterns:
    if not any(pattern.search(name) or pattern.search(r.get("error", "")) for name, r in old.items()):
        sys.exit(f"No baseline preset or diagnostic matches {pattern.pattern!r}.")
out.mkdir(parents=True, exist_ok=False)
save("scan.json", scan)
cohort = []
for row in scan["rows"]:
    prior = old[row["name"]]
    if (args.full or prior["status"] == "pending-comparison" or row.get("import") != prior.get("import") or row.get("error") != prior.get("error")
            or any(p.search(row["name"]) or p.search(prior.get("error", "")) for p in patterns)):
        cohort.append(row)
save("cohort.json", {"rows": cohort})
selected = [r for r in cohort if "import" in r]
if selected:
    native_output = out / "native"
    native_output.mkdir()
    capture = run("bun", "verification/native/corpus.ts", native, "--scan", out / "cohort.json", presets,
                  env=dict(env, TMPDIR=str(native_output), MLEKO_CAPTURE_ONLY="1"), stdout=subprocess.PIPE, check=True)
    manifest = next(line.removeprefix("Native comparison manifest ") for line in capture.stdout.splitlines()
                    if line.startswith("Native comparison manifest "))
    entries = json.loads(Path(manifest).read_text())
    save("native-manifest.json", entries)
    env["MLEKO_MILK_CORPUS"] = str(out / "native-manifest.json")
    run("bun", "run", "build", check=True)
    with (out / "browser.json").open("w") as report:
        browser = run("bunx", "playwright", "test", "-c", "apps/playground/playwright.config.ts",
                      "-g", "native comparison", "--output", out / "frames", "--reporter=json", stdout=report)
    result = json.loads(run(sys.executable, "verification/native/ledger.py", out / "cohort.json",
                            out / "browser.json", out / "frames", baseline["presetRevision"],
                            stdout=subprocess.PIPE, check=True).stdout)
    if result["projectM"] != entries[0]["projectM"]:
        sys.exit("Browser and native comparator versions differ.")
    # projectM rejects a name split across two equation lines; its reference for such an original
    # is a copy with the name whole, as MilkDrop 2 and Mleko read the original.
    joined = {entry["file"] for entry in entries if entry.get("nativeSource")}
    for row in result["rows"]:
        if str(presets / row["name"]) in joined:
            row["nativeSource"] = "joined-lines"
else:
    result = {"presetRevision": baseline["presetRevision"], "projectM": baseline.get("projectM", "4.1.3"),
              "rows": [dict(r, status="import-error") for r in cohort]}
save("ledger.json", result)
changes = [{"name": r["name"], "from": old[r["name"]]["status"], "to": r["status"]}
           for r in result["rows"] if old[r["name"]]["status"] != r["status"]]
next_errors = Counter(r["error"] for r in result["rows"] if "error" in r and old[r["name"]].get("error") != r["error"])
print(json.dumps({"newDiagnostics": next_errors, "scanned": len(scan["rows"]), "compared": len(selected),
                  "outcomes": Counter(r["status"] for r in result["rows"]), "changes": changes}, indent=2))
sys.exit(int(any(r["status"] != "matched" for r in result["rows"]) or (bool(selected) and browser.returncode != 0)))
