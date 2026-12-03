"""Measure how wrong image, sampler and depth choices affect the native fixture."""
import json
import os
from pathlib import Path
import subprocess
import sys

reference, output = (Path(value).resolve() for value in sys.argv[1:])
root = Path(__file__).resolve().parents[3]
fixture = (root / "verification/fixtures/multi-images.milk").read_text()
controls = {
    "same-image": ("sampler_noise_hq,p", "sampler_noise_lq,p"),
    "wrong-filter": ("sampler_pw_noise_lq", "sampler_noise_lq"),
    "fixed-depth": ("time*0.11", "0"),
}
output.mkdir(parents=True)
frames = [1, 30, 60, 90, 120]


def capture(name, source):
    path = output / name
    path.mkdir()
    preset = path / "preset.milk"
    preset.write_text(source)
    env = dict(os.environ, WIDMO_TRACE=str(path / "signals.f32"),
               WIDMO_TEXTURE_DIR=str(root / "packages/widmo/assets"))
    subprocess.run([reference, preset, path], env=env, check=True)
    images = {}
    for n in frames:
        data = (path / f"{n}.ppm").read_bytes()
        header = b"P6\n640 400\n255\n"
        if not data.startswith(header) or len(data) != len(header) + 640 * 400 * 3:
            raise ValueError("Unexpected reference image")
        images[n] = data[len(header):]
    return images


baseline = capture("baseline", fixture)
report = {}
for name, (old, new) in controls.items():
    if fixture.count(old) != 1:
        raise ValueError(f"Fixture no longer supports {name}")
    captured = capture(name, fixture.replace(old, new))
    results = {}
    for n in frames:
        differences = bytes(abs(a - b) for a, b in zip(baseline[n], captured[n]))
        results[n] = {
            "mae": sum(differences) / len(differences),
            "changed": sum(max(pixel) > 16 for pixel in zip(
                differences[0::3], differences[1::3], differences[2::3])) / (640 * 400),
        }
    if all(m["mae"] <= 3 and m["changed"] <= 0.03 for m in results.values()):
        raise ValueError(f"Fixture did not detect {name}")
    report[name] = results
(output / "controls.json").write_text(json.dumps(report, indent=2) + "\n")
