"""Run a separate 1080p client against the instrumented 4.1.8 install."""
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
install, pack, output = (Path(p).resolve() for p in sys.argv[1:])
output.mkdir(parents=True, exist_ok=False)
baseline = here.parent / "frame-60-4.1.8"
selected = json.loads((baseline / "measurements.json").read_text())["focused"]
rows = json.loads((baseline / "after.json").read_text())["rows"]
checkpoints = [1, 30, 60, 90, 120, 180, 300, 600, 900, 1200, 1800, 2400, 3000, 3600]

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

# Only the client changes. Keep time and analysis continuous across PCM repeats.
source = (here.parent / "native/reference.mm").read_text()
for old, new in [
    ("portrait ? 400 : 640", "1920"),
    ("portrait ? 640 : 400", "1080"),
    ("frame<120", "frame<3600"),
    ("120 frames on", "3600 frames on"),
    ("float pcm[800*2];", "const int phase = frame % 120; float pcm[800*2];"),
    ("(frame*800+i)", "(phase*800+i)"),
    ("frame < 30 ? 0.3 : frame < 78 ? 0.9 : frame == 78", "phase < 30 ? 0.3 : phase < 78 ? 0.9 : phase == 78"),
    ('std::getenv("WIDMO_ALL_FRAMES") || frame==0 || (frame+1)%30==0',
     " || ".join(f"frame=={n-1}" for n in checkpoints)),
]:
    assert source.count(old) == 1, old
    source = source.replace(old, new)

client = output / "reference.mm"
client.write_text(source)
binary = output / "reference"
subprocess.run(["clang++", "-std=c++17", "-Wno-deprecated-declarations", "-framework", "AppKit",
                "-framework", "OpenGL", "-I" + str(install / "include"), "-L" + str(install / "lib"),
                "-Wl,-rpath," + str(install / "lib"), client, "-lprojectM-4", "-o", binary], check=True)
version = subprocess.check_output([binary, "--version"], text=True).strip()
assert version == "4.1.8"
report = dict(version=version, clientSource=sha(client), binary=sha(binary),
              library=sha(install / "lib/libprojectM-4.dylib"), checkpoints=checkpoints, presets=[])
for i, preset in enumerate(selected):
    name = next(row["name"] for row in rows if row["sha256"] == preset["sha256"])
    path = pack / name
    assert sha(path) == preset["sha256"]
    folder = output / str(i)
    folder.mkdir()
    trace = folder / "signals.f32"
    env = dict(os.environ, WIDMO_TRACE=str(trace),
               WIDMO_TEXTURE_DIR=str(here.parents[1] / "packages/widmo/assets"))
    print(name, flush=True)
    run = subprocess.run([binary, path, folder], env=env, capture_output=True, text=True, check=True)
    assert trace.stat().st_size == 3600 * 963 * 4
    assert all((folder / f"{n}.ppm").stat().st_size > 1920 * 1080 * 3 for n in checkpoints)
    report["presets"].append(dict(name=name, sha256=sha(path), trace=sha(trace),
                                  native=run.stdout.strip(), warnings=run.stderr.strip()))
    (output / "native.json").write_text(json.dumps(report, indent=2) + "\n")
