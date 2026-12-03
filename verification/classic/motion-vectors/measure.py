"""Collect the fixed-endpoint and sampled-map comparisons for each verified original."""
import json
import sys
from pathlib import Path


def measure(job):
    folder = Path(job["dir"])
    header, *segments = (folder / "lines.txt").read_text().splitlines()
    if len(header.split()) != 9 or any(len(line.split()) != 18 for line in segments):
        raise ValueError(f"Incomplete transform feedback in {folder}")

    def comparison(name):
        result = json.loads((folder / (name + ".json")).read_text())
        if result["lines"] != len(segments):
            raise ValueError(f"Wrong line count in {name} at {folder}")
        return result

    return {
        "name": job["name"], "sha256": job["sha256"], "frame": job["frame"],
        "lines": len(segments), "nativeParameters": list(map(float, header.split())),
        "firstNativeSegment": list(map(float, segments[0].split())),
        "fixedEndpoints": {name: comparison(name) for name in ("before", "after")},
        "sampledNativeMap": comparison("sampled"),
    }


jobs = json.loads(Path(sys.argv[1]).read_text())
print(json.dumps([measure(job) for job in jobs], indent=2))
