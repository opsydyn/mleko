"""Run the native binding census and compare its checkpoints with an unprobed build."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def capture(reference, library, preset, output, assets, probe):
    output.mkdir(parents=True)
    env = {**os.environ, "DYLD_LIBRARY_PATH": str(library),
           "MLEKO_TEXTURE_DIR": str(assets), "MLEKO_SHADER_DUMP": str(output),
           "MLEKO_TRACE": str(output / "signals.f32")}
    env.pop("MLEKO_BINDINGS", None)
    if probe:
        env["MLEKO_BINDINGS"] = str(output / "bindings")
    with (output / "log").open("w") as log:
        subprocess.run([reference, preset, output], env=env, stdout=log,
                       stderr=subprocess.STDOUT, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("reference", "control_lib", "probe_lib", "pack", "assets", "output"):
        parser.add_argument(name, type=lambda value: Path(value).resolve())
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    ledger = json.loads((here.parent / "loops-and/corpus.json").read_text())
    targets = [r for r in ledger["rows"] if r.get("error", "").startswith(
        ("Missing preset texture", "Multiple named images"))]
    if len(targets) != 23:
        raise ValueError("Expected the original 23-file cohort")
    args.output.mkdir(parents=True)
    rows = []
    for row in targets:
        preset = args.pack / row["name"]
        if digest(preset) != row["sha256"]:
            raise ValueError(f"Preset hash mismatch for {preset}")
        work = args.output / row["sha256"]
        for label, library in (("control", args.control_lib), ("probe", args.probe_lib)):
            capture(args.reference, library, preset, work / label, args.assets, label == "probe")
        probe = work / "probe"
        hashes = {}
        for frame in (1, 30, 60, 90, 120):
            filename = f"{frame}.ppm"
            hashes[frame] = digest(probe / filename)
            if hashes[frame] != digest(work / "control" / filename):
                raise ValueError(f"Probe changed {preset} at frame {frame}")
        bindings = (probe / "bindings").read_text().splitlines()
        if {line.split()[0] for line in bindings} != {"0", "1"}:
            raise ValueError(f"Missing binding observations for {preset}")
        rows.append({"name": row["name"], "sha256": row["sha256"], "importError": row["error"],
                     "checkpointSha256": hashes, "bindings": bindings,
                     "shaderDiagnostics": [s for s in (probe / "log").read_text().splitlines()
                                           if "Undeclared identifier" in s],
                     "shaderSha256": {p.name: digest(p) for p in sorted(probe.glob("*.glsl"))}})
        print(row["name"], flush=True)
    result = {"presetRevision": ledger["presetRevision"], "assets": {
        p.name: digest(p) for p in sorted(args.assets.iterdir()) if p.is_file()}, "rows": rows}
    (args.output / "bindings.json").write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()
