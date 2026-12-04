"""Write separate recovery copies of the eleven hash-pinned originals."""
import hashlib
import json
from pathlib import Path
import re
import sys

source, destination = map(Path, sys.argv[1:])
audit = Path(__file__).with_name("originals.jsonl")
copies = []
for line in audit.read_text().splitlines():
    row = json.loads(line)
    name = row["name"]
    original = (source / name).read_bytes()
    if hashlib.sha256(original).hexdigest() != row["sha256"]:
        sys.exit("Original differs from the audited bytes: " + name)
    if "Unknown Power Source" in name:
        pattern = rb"(,t)(\r?\nper_pixel_2=)(reb_Att)"
        replacement = rb"\1\3\2"
    elif "Starover" in name:
        # MilkDrop 2 concatenates the numbered values into the identifier cyyspeed.
        pattern = rb"(yspeed = yspeed - cy)(\r?\nper_frame_23=)(yspeed)"
        replacement = rb"\1\3\2"
    else:
        pattern = rb"(k1 =  is_)(\r?\nper_frame_\d+=)(beat)"
        replacement = rb"\1\3\2"
    repaired, count = re.subn(pattern, replacement, original)
    if count != 1:
        sys.exit("Expected one audited boundary in " + name)
    copies.append((Path(name).name, repaired))

destination.mkdir(parents=True, exist_ok=False)
for name, repaired in copies:
    (destination / name).write_bytes(repaired)
