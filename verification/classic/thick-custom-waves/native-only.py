"""Record native checkpoint digests for selected originals blocked at Mleko import."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

presets, native, cohort, assets = map(Path, sys.argv[1:])
rows = []
for row in json.loads(cohort.read_text())["rows"]:
    if "error" not in row:
        continue
    preset = presets / row["name"]
    if hashlib.sha256(preset.read_bytes()).hexdigest() != row["sha256"]:
        raise ValueError(preset)
    with tempfile.TemporaryDirectory() as dirname:
        folder = Path(dirname)
        env = {**os.environ, "MLEKO_TRACE": str(folder / "signals.f32"), "MLEKO_TEXTURE_DIR": str(assets)}
        run = subprocess.run([native, preset, folder], env=env, capture_output=True, text=True)
        entry = {"name": row["name"], "exit": run.returncode}
        if run.returncode:
            entry["diagnostic"] = run.stderr.strip().splitlines()
        else:
            if "120 frames on " not in run.stdout:
                raise ValueError(f"Incomplete capture for {preset}")
            hashes = {}
            for frame in [1, 30, 60, 90, 120]:
                image = (folder / f"{frame}.ppm").read_bytes()
                header = b"P6\n640 400\n255\n"
                if not image.startswith(header) or len(image) != len(header) + 640 * 400 * 3:
                    raise ValueError(f"Incomplete frame {frame} for {preset}")
                hashes[str(frame)] = hashlib.sha256(image[len(header):]).hexdigest()
            entry["rgbSha256"] = hashes
        rows.append(entry)
print(json.dumps(rows, ensure_ascii=False, indent=2))
