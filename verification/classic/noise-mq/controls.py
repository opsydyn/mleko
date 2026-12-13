"""Compare fractional MQ samples against filter and wrap counterfactuals in projectM."""
import json
import os
from pathlib import Path
import subprocess
import sys

reference, work = (Path(arg).resolve() for arg in sys.argv[1:])
fixture = (Path(__file__).resolve().parents[2] / "fixtures/noise-mq.milk").read_text()
work.mkdir(parents=True)
versions = {
    "author": fixture,
    "swapped": fixture.replace("sampler_noise_mq", "sampler_SWAP").replace(
        "sampler_pw_noise_mq", "sampler_noise_mq").replace("sampler_SWAP", "sampler_pw_noise_mq"),
    "clamped": fixture.replace("sampler_noise_mq", "sampler_fc_noise_mq").replace(
        "sampler_pw_noise_mq", "sampler_pc_noise_mq"),
}
for name, source in versions.items():
    dest = work / name
    dest.mkdir()
    preset = dest / "control.milk"
    preset.write_text(source)
    subprocess.run([reference, preset, dest], check=True,
                   env=dict(os.environ, MLEKO_TRACE=str(dest / "signals.f32")))

header = b"P6\n640 400\n255\n"
def read(name, frame):
    data = (work / name / f"{frame}.ppm").read_bytes()
    assert data.startswith(header) and len(data) == len(header) + 640 * 400 * 3
    return data[len(header):]

metrics = {}
for frame in (1, 30, 60, 90, 120):
    original = read("author", frame)
    metrics[frame] = {}
    for name in ("swapped", "clamped"):
        other = read(name, frame)
        means = [sum(abs(a-b) for a,b in zip(original[i::3], other[i::3])) / (640*400)
                 for i in range(3)]
        assert min(means) > 1
        metrics[frame][name] = means
(work / "controls.json").write_text(json.dumps(metrics, indent=2) + "\n")
