"""Combine a Mleko importer scan and a Playwright JSON run into a portable per-file ledger."""
import json
import sys
import re
from pathlib import Path

scan_path, report_path, results_path = map(Path, sys.argv[1:4])
rows = json.loads(scan_path.read_text())["rows"]
report = json.loads(report_path.read_text())
if report["errors"]:
    raise ValueError("Browser run reported infrastructure errors")
by_name = {Path(row["name"]).stem: row for row in rows if "import" in row}
if len(by_name) != sum("import" in row for row in rows):
    raise ValueError("Preset basenames must be unique for this comparator")

def specs(suite):
    yield from suite.get("specs", [])
    for child in suite.get("suites", []):
        yield from specs(child)

seen = set()
versions = set()
for spec in specs(report):
    prefix = "native comparison "
    if not spec["title"].startswith(prefix):
        continue
    name = spec["title"][len(prefix):]
    row = by_name[name]
    if name in seen:
        raise ValueError(f"Repeated comparison for {name}")
    seen.add(name)
    test, = spec["tests"]
    # Historical reports predate comparator annotations.
    version = next((a["description"] for a in test.get("annotations", []) if a["type"] == "projectM"), "4.1.3")
    versions.add(version)
    if version not in ("4.1.3", "4.1.8") or len(versions) > 1:
        raise ValueError("Expected a single pinned projectM version")
    result, = test["results"]
    if result["status"] not in ("passed", "failed", "timedOut"):
        raise ValueError(f"Incomplete comparison for {name}")
    video = next(a for a in result["attachments"] if a["name"] == "video")
    metrics = results_path / Path(video["path"]).parent.name / "comparison" / "metrics.json"
    if metrics.exists():
        frames = json.loads(metrics.read_text())
        if set(frames) != {"1", "30", "60", "90", "120"}:
            raise ValueError(f"Incomplete checkpoint measurements for {name}")
        row["status"] = "matched" if result["status"] == "passed" else "diverged"
        row["frames"] = frames
    else:
        if result["status"] == "passed":
            raise ValueError(f"Missing metrics for {name}")
        row["status"] = "browser-error"
        message = re.sub(r"\x1b\[[0-9;]*m", "", result["errors"][0]["message"])
        lines = message.splitlines()
        # A multiline shader diagnostic is displayed as a Playwright text diff.
        added = next((line[2:] for line in lines if line.startswith("+ ") and " · " in line), None)
        row["diagnostic"] = added or next((line for line in lines if line.startswith("Received:")), lines[0])
if seen != set(by_name):
    raise ValueError("Every imported preset must have a browser result")
for row in rows:
    if "error" in row:
        row["status"] = "import-error"
print(json.dumps({"presetRevision": sys.argv[4], "projectM": next(iter(versions), "4.1.3"),
                  "rows": rows}, ensure_ascii=False, indent=2))
