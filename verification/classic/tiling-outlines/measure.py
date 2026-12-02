"""Pair the projectM PPM readbacks with the Widmo hardware browser measurements."""

import json
from pathlib import Path
import sys

STAGES = ("edge", "fill", "line")
HEADER = b"P6\n640 400\n255\n"


def native_samples(path, pose, controls):
    image = path.read_bytes()
    if not image.startswith(HEADER) or len(image) != len(HEADER) + 640 * 400 * 3:
        raise ValueError(f"Unexpected PPM {path}")

    def pixel(x, y):
        start = len(HEADER) + 3 * (640 * y + x)
        return list(image[start : start + 3])

    return [
        {
            "frame": pose["frame"],
            "originalFrame": pose["originalFrame"],
            "x": x,
            "y": y,
            "back": pixel(x, 390),
            "edge": pixel(x, y),
            "fill": [pixel(x, c["fillRow"]) for c in controls],
            "line": [pixel(x, c["lineRow"]) for c in controls],
        }
        for x, y in pose["points"]
    ]


def compare(inputs, native, browser):
    plan = json.loads((inputs / "matrix.json").read_text())
    browser_runs = {}
    for path in browser.glob("*/samples.json"):
        run = json.loads(path.read_text())
        if run["file"] in browser_runs:
            raise ValueError(f"Duplicate browser run for {run['file']}")
        browser_runs[run["file"]] = run["samples"]

    rows = []
    for preset in sorted(inputs.glob("*.milk")):
        reference = [
            sample
            for pose in plan["poses"]
            for sample in native_samples(
                native / preset.stem / f"{pose['frame']}.ppm", pose, plan["controls"]
            )
        ]
        for n, w in zip(reference, browser_runs[preset.name], strict=True):
            if any(n[k] != w[k] for k in ("frame", "originalFrame", "x", "y", "back")):
                raise ValueError(f"Inconsistent inputs for {preset.name} at ({n['x']}, {n['y']})")
            rows.append({
                "preset": preset.stem,
                "frame": n["originalFrame"],
                "x": n["x"],
                "y": n["y"],
                "background": n["back"],
                "native": {k: n[k] for k in STAGES},
                "widmo": {k: w[k] for k in STAGES},
            })
    if len(rows) != 108:
        raise ValueError(f"Incomplete matrix ({len(rows)} rows)")
    return plan, rows


def report(rows):
    for stage in STAGES:
        def colors(engine):
            values = [r[engine][stage] for r in rows]
            if stage == "edge":
                return values
            return [color for group in values for color in group]

        native = colors("native")
        pairs = list(zip(native, colors("widmo"), strict=True))
        mismatches = sum(a != b for a, b in pairs)
        maximum = max(abs(x - y) for a, b in pairs for x, y in zip(a, b, strict=True))
        print(stage, len(pairs), mismatches, maximum)


if __name__ == "__main__":
    inputs, native, browser, out = map(Path, sys.argv[1:])
    plan, rows = compare(inputs, native, browser)
    # One line per sample keeps the evidence inspectable and diffable.
    header = json.dumps({"controls": plan["controls"], "poses": plan["poses"]}, indent=2)[:-2]
    body = ",\n    ".join(json.dumps(row, separators=(",", ":")) for row in rows)
    out.write_text(header + ',\n  "samples": [\n    ' + body + "\n  ]\n}\n")
    report(rows)
