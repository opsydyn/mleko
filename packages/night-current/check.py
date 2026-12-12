"""Read back the actual MIDI and WAV deliverables and check the master ceiling."""
import hashlib
import re
import wave
from io import BytesIO
from pathlib import Path
from struct import unpack

root = Path("dist")
files = sorted((root / "stems").glob("*.wav")) + sorted(root.glob("*.wav"))
assert len(files) == 14
for path in files:
    with wave.open(str(path)) as wav:
        assert wav.getparams()[:4] == (2, 3, 48000, 17280000), path

def vlq(stream):
    value = 0
    while True:
        byte = stream.read(1)[0]
        value = (value << 7) | (byte & 127)
        if byte < 128:
            return value

midi = root / "Night Current.mid"
data = BytesIO(midi.read_bytes())
assert unpack(">4sIHHH", data.read(14)) == (b"MThd", 6, 1, 13, 960)
notes = []
for idx in range(13):
    tag, size = unpack(">4sI", data.read(8))
    assert tag == b"MTrk"
    stream = BytesIO(data.read(size))
    tick, active = 0, {}
    while stream.tell() < size:
        tick += vlq(stream)
        cmd = stream.read(1)[0]
        if cmd == 255:
            meta = stream.read(1)[0]
            payload = stream.read(vlq(stream))
            if meta == 81:
                assert int.from_bytes(payload, "big") == round(60000000/134)
            if meta == 47:
                assert tick == 201*4*960 and stream.tell() == size
            continue
        key, vel = stream.read(2)
        frame = round(tick*48000*60/134/960)
        if cmd >> 4 == 9:
            assert key not in active, (idx, key, tick)
            active[key] = (frame, vel)
        else:
            assert cmd >> 4 == 8
            start, velocity = active.pop(key)
            notes.append((start, frame, idx-1, key, velocity))
    assert not active
assert not data.read()
score = (root / "score.tsv").read_text().splitlines()
assert sorted(notes) == [tuple(map(int, line.split())) for line in score]
print(len(notes), "MIDI notes match the render score")
peak = float(re.search(r"Peak:\s+([-0-9.]+)", (root/"loudness.txt").read_text())[1])
assert peak <= -1, peak
with (root / "SHA256SUMS").open("w") as out:
    for path in files + [midi, root/"score.tsv", root/"Night Current.mp3"]:
        with path.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        print(digest, "  ", path.relative_to(root), sep="", file=out)
