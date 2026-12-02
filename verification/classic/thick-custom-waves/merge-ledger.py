"""Merge this cohort and Acid Angel's retained evidence into the preceding full ledger."""
import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
def read(path):
    return json.loads(Path(path).read_text())

previous = read(here.parent / "warp-unit-zero/corpus.json")
sequence = read(here.parent / "acid-angel-wave-fix/sequence.json")
batch = read(sys.argv[1])
assert previous["presetRevision"] == batch["presetRevision"]
selected = {r["name"] for r in read(here / "selected.json")}
updates = {r["name"]: r for r in batch["rows"]}
assert len(updates) == len(batch["rows"]) and set(updates) == selected - {sequence["name"]}
checkpoints = ["1", "30", "60", "90", "120"]

def passes(frame):
    return (frame["mae"] <= 3 and frame["changed"] <= .03 and
            all(frame[k] is None or frame[k] >= .9 for k in ("precision", "recall")))

for row in previous["rows"]:
    if row["name"] == sequence["name"]:
        assert sequence["sha256"] == row["sha256"] and len(sequence["frames"]) == 120
        assert all(passes(v) for v in sequence["frames"].values())
        row.update(status="matched", frames={f: sequence["frames"][f] for f in checkpoints})
    elif row["name"] in updates:
        replacement = updates[row["name"]]
        assert row["sha256"] == replacement["sha256"]
        if "frames" in replacement:
            assert set(replacement["frames"]) == set(checkpoints)
            assert (replacement["status"] == "matched") == all(passes(f) for f in replacement["frames"].values())
        row.clear()
        row.update(replacement)
print(json.dumps(previous, ensure_ascii=False, indent=2))
