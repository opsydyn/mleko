"""Build a candidate corpus and checkpoint summary from a completed five-checkpoint batch.

Run: python3 verification/native/closeout.py BASELINE.json BATCH_DIRECTORY
The baseline and the raw batch evidence are read-only.
"""
import json
import sys
from collections import Counter
from pathlib import Path

frames = ["1", "30", "60", "90", "120"]


def indexed(path):
    report = json.loads(path.read_text())
    rows = {row["name"]: row for row in report["rows"]}
    if len(rows) != len(report["rows"]):
        raise ValueError(f"Duplicate preset names in {path}")
    return report.get("presetRevision"), report.get("projectM", "4.1.3"), rows


def passing(row):
    if row["status"] == "import-error":
        return []
    metrics = row.get("frames", {})
    if row["status"] not in ("matched", "diverged") or set(metrics) != set(frames):
        raise ValueError("Incomplete GPU replay: " + row["name"])
    passed = [frame for frame in frames if metrics[frame]["mae"] <= 3
              and metrics[frame]["changed"] <= 0.03
              and all(metrics[frame][key] is None or metrics[frame][key] >= 0.9
                      for key in ("precision", "recall"))]
    if (row["status"] == "matched") != (len(passed) == len(frames)):
        raise ValueError("Metrics disagree with browser outcome: " + row["name"])
    return passed


baseline, directory = map(Path, sys.argv[1:])
revision, previous_version, old = indexed(baseline)
_, _, scan = indexed(directory / "scan.json")
_, _, cohort = indexed(directory / "cohort.json")
batch_revision, projectm, replay = indexed(directory / "ledger.json")
if previous_version != projectm and replay.keys() != old.keys():
    raise ValueError("Cannot carry forward checkpoints from a different projectM version")
if revision != batch_revision or set(cohort) != set(replay) or old.keys() != scan.keys():
    raise ValueError("Revision or membership mismatch")
for name, row in scan.items():
    prior = old[name]
    if row["sha256"] != prior["sha256"]:
        raise ValueError("Source changed: " + name)
    if name in cohort and cohort[name] != row:
        raise ValueError("Cohort differs from scan: " + name)
    observed = replay.get(name, prior)
    if any(observed.get(k) != row.get(k) for k in ("import", "error", "sha256")):
        raise ValueError("Missing or stale replay: " + name)

current = {**old, **replay}
cohort_rows = []
gained = lost = 0
for name, row in replay.items():
    before, after = passing(old[name]), passing(row)
    gained += len(set(after) - set(before))
    lost += len(set(before) - set(after))
    cohort_rows.append({"name": name, "was": old[name]["status"], "now": row["status"],
                        "priorDiagnostic": old[name].get("error"), "nextDiagnostic": row.get("error"),
                        "previousPassingFrames": before, "passingFrames": after})

first_failure = Counter()
one_failure = {frame: [] for frame in frames}
for name, row in current.items():
    passed = passing(row)
    if row["status"] == "diverged":
        failed = [frame for frame in frames if frame not in passed]
        first_failure[failed[0]] += 1
        if len(failed) == 1:
            one_failure[failed[0]].append(name)

summary = {"outcomes": Counter(r["status"] for r in current.values()),
           "cohortOutcomes": Counter(r["status"] for r in replay.values()),
           "passingCheckpointsGained": gained, "passingCheckpointsLost": lost,
           "firstFailingCheckpoint": first_failure, "singleFailingCheckpoint": one_failure,
           "remainingImportDiagnostics": Counter(r["error"] for r in current.values() if "error" in r)}
for filename, data in [("candidate-corpus.json", {"projectM": projectm, "presetRevision": revision, "rows": list(current.values())}),
                       ("checkpoint-summary.json", summary), ("cohort-outcomes.json", cohort_rows)]:
    (directory / filename).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
print(json.dumps({k: summary[k] for k in ("outcomes", "cohortOutcomes", "passingCheckpointsGained",
                                          "passingCheckpointsLost")}, indent=2))
