"""Verify that the three hardware replay reports reproduce the published corpus."""
from collections import Counter
import json
from pathlib import Path

root = Path(__file__).resolve().parent
def read(path):
    return json.loads(path.read_text())

def index(rows):
    result = {r["name"]: r for r in rows}
    assert len(rows) == len(result)
    return result

frames = {"1", "30", "60", "90", "120"}
def passes(row):
    if row["status"] == "import-error":
        assert row.get("error") and "frames" not in row
        return set()
    assert set(row["frames"]) == frames
    passing = {f for f, m in row["frames"].items() if m["mae"] <= 3
               and m["changed"] <= .03 and all(m[k] is None or m[k] >= .9 for k in ("precision", "recall"))}
    assert row["status"] == ("matched" if passing == frames else "diverged")
    return passing

old = read(root.parent / "warp-domain/corpus.json")
current = index(old["rows"])
original = current.copy()
replays = set()
for file in ("full-replay.json", "second-replay.json", "third-replay.json"):
    for name, row in index(read(root / file)).items():
        assert current[name]["sha256"] == row["sha256"]
        assert passes(current[name]) <= passes(row), name
        current[name] = row
        if "frames" in row:
            replays.add(name)
assert {name for name, row in original.items() if row["status"] == "diverged"} <= replays
published = read(root / "corpus.json")
assert published["presetRevision"] == old["presetRevision"]
assert index(published["rows"]) == current
assert set(index(read(root / "remaining.json"))) == {n for n,r in current.items() if r["status"] != "matched"}
audit = index([json.loads(line) for line in (root / "native-imports.jsonl").read_text().splitlines()])
assert set(audit) == {n for n,r in original.items() if r["status"] == "import-error"}
for n, row in audit.items():
    assert row["sha256"] == current[n]["sha256"]
    if row["native"] == "rejected":
        assert current[n]["status"] == "import-error"
    else:
        assert row["native"] == "rendered" and set(row["checkpoints"]) == frames
print(len(replays), "distinct originals replayed", dict(Counter(r["status"] for r in current.values())))
print(sum(len(passes(r)) - len(passes(original[n])) for n,r in current.items()), "checkpoints gained")
