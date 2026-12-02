"""Select enabled line strips with thick copies from digest-pinned .milk files."""
import hashlib
import json
import re
import sys
from pathlib import Path

presets = Path(sys.argv[1])
baseline = json.loads(Path(sys.argv[2]).read_text())
flag = re.compile(r"^wavecode_([0-3])_(enabled|bdrawthick|busedots)\s*=\s*(.*)$", re.I)
selected = []
for row in baseline["rows"]:
    raw = (presets / row["name"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != row["sha256"]:
        raise ValueError(row["name"])
    slots = [{} for _ in range(4)]
    for line in raw.decode("utf-8-sig", errors="replace").splitlines():
        match = flag.fullmatch(line.strip())
        if match:
            index, key, value = match.groups()
            slots[int(index)][key.lower()] = float(value.split("//")[0].strip()) != 0
    indices = [i for i, s in enumerate(slots)
               if s.get("enabled") and s.get("bdrawthick") and not s.get("busedots")]
    if indices:
        selected.append({"name": row["name"], "slots": indices})
print(json.dumps(selected, indent=2, ensure_ascii=False))
