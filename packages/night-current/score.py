"""Night Current. All positions are zero-based, in bars and sixteenths."""
from pathlib import Path
from struct import pack

OUT = Path("dist")
OUT.mkdir(exist_ok=True)
PPQ, BPM, BARS = 960, 134, 201
END = BARS * 4 * PPQ
names = ["Kick", "Clap", "Closed hat", "Open hat", "Ride", "Rim", "Floor tom",
         "Undertow", "Arc", "Glass", "Horizon", "Pressure"]
keys = [36, 39, 42, 46, 51, 37, 41]
events = []
sections = {0:"Intake", 16:"Undertow", 32:"Arc", 64:"Crosscurrent", 80:"Suspension",
            96:"First drop", 128:"Vacuum", 144:"Second drop", 176:"Release",
            192:"Runout", 200:"Tail"}


def hit(part, step, velocity, note=None, length=0.8, late=0):
    start = round((bar * 16 + step + late) * PPQ / 4)
    stop = min(END, start + round(length * PPQ / 4))
    events.append((start, stop, part, keys[part] if note is None else note, velocity))


# Fm9, Dbmaj9, Eb6/9, Cm7. The hook answers its three-note rise with a falling minor third.
chords = [[53, 60, 63, 68, 79], [49, 60, 65, 68, 75],
          [51, 58, 65, 67, 72], [48, 58, 63, 67, 75]]
hook = [
    {0:53, 3:60, 6:63, 7:65, 10:60, 14:56},
    {2:53, 5:60, 6:65, 9:68, 11:65, 15:63},
    {0:53, 3:60, 6:63, 7:65, 10:72, 13:68, 15:67},
    {2:65, 5:63, 8:60, 11:55, 14:56},
]
for bar in range(200):
    p = bar % 8
    air = 80 <= bar < 96 or 128 <= bar < 144
    peak = 48 <= bar < 80 or 96 <= bar < 128 or 144 <= bar < 176
    cut = bar in [31, 63, 79, 95, 111, 127, 143, 159, 175, 191]
    chord = chords[(bar // 4) % 4]
    if bar % 4 == 0 and bar < 192:
        for n in chord:
            hit(10, 0, 103 if air else 65, n, 54 if bar in (92, 140) else 62)
    if bar in (0, 16, 32, 64, 80, 96, 112, 128, 144, 160, 176, 192):
        hit(11, 0, 115, 60, 25)
    if bar in (28, 60, 76, 88, 108, 124, 136, 156, 172):
        hit(11, 0, 104, 72, 126 if air else 63)
    for s in range(16):
        if cut and s >= (12 if bar != 143 else 10):
            continue
        swing = .065 if s % 2 else 0
        if not air:
            if s % 4 == 0:
                hit(0, s, 125 if s == 0 else 119)
            if bar >= 8 and s in (4, 12) and bar < 196:
                hit(1, s, 102 if s == 4 else 112, late=.025)
            if s % 4 == 2 and bar < 198:
                hit(3, s, [90, 80, 101, 88][s // 4], length=1.55)
            if 4 <= bar < 192 and s % 4 != 2 and (peak or s % 2):
                hit(2, s, [56, 41, 0, 76][s % 4] + (s * 7 + bar * 11) % 16, late=swing)
            if bar in range(64, 80) or 112 <= bar < 128 or 152 <= bar < 176:
                if s % 2 == 0:
                    hit(4, s, 80 if s % 4 == 0 else 45, length=1.65)
            if 8 <= bar < 192 and s in ([3, 7, 10, 15] if p % 2 else [3, 6, 11]):
                hit(5, s, 60 + (bar * 3 + s * 9) % 37, late=swing)
            if p in (3, 7) and s in ([9, 11, 14] if p == 7 else [7, 13]):
                hit(6, s, 101 if s == 11 else 82, late=swing)
            if 16 <= bar < 192 and s % 4 and not (s == 7 and p % 2):
                n = 29
                if s == 11 and p in (1, 5, 7):
                    n = 41
                if s in (13, 14, 15) and p in (3, 7):
                    n = [32, 36, 39][s - 13] if p == 3 else [36, 32, 27][s - 13]
                hit(7, s, [0, 88, 117, 77][s % 4], n, .83, swing * .4)
        elif p >= 4 and s % 4 == 2:
            hit(2, s, 45 + 8 * p)
        if bar in (30, 62, 94, 95, 110, 126, 142, 143, 158, 174) and (air or s not in (4, 12)) and s % (1 if cut else 2) == 0:
            hit(1, s, 38 + 4 * s, late=.04)
        if 8 <= bar < 188 and s in ([2, 8, 13] if p == 3 else [6] if p % 2 == 0 else [11]):
            for n in chord[1:]:
                hit(9, s, 80 if s == 6 else 62, n, 1.25)
        if 32 <= bar < 176 and (not air or bar >= 88 and bar < 96 or bar >= 136):
            line = hook[bar % 4]
            if s in line and (bar >= 48 or s in (0, 3, 6, 9, 14)):
                n = line[s] + (12 if 160 <= bar < 168 and s >= 8 else 0)
                hit(8, s, 120 if s in (0, 6, 9, 14) else 88, n,
                    .94 if s + 1 in line or s == 15 else 1.55, swing * .35)

events.sort()
with (OUT / "score.tsv").open("w") as f:
    for a, b, *data in events:
        print(round(a * 48000 * 60 / BPM / PPQ), round(b * 48000 * 60 / BPM / PPQ),
              *data, file=f, sep="\t")


def vlq(n):
    result = bytes([n & 127])
    while n > 127:
        n >>= 7
        result = bytes([128 | (n & 127)]) + result
    return result


def chunk(tag, data):
    return tag + pack(">I", len(data)) + data


def track(name, messages):
    data = bytearray(b"\x00\xff\x03" + vlq(len(name)) + name.encode())
    last = 0
    for tick, msg in sorted(messages):
        data.extend(vlq(tick - last) + msg)
        last = tick
    data.extend(vlq(END - last) + b"\xff\x2f\x00")
    return chunk(b"MTrk", data)


meta = [(0, b"\xff\x51\x03" + round(60000000 / BPM).to_bytes(3, "big")),
        (0, b"\xff\x58\x04\x04\x02\x18\x08"), (0, b"\xff\x59\x02\xfc\x01")]
for bar, label in sections.items():
    meta.append((bar * PPQ * 4, b"\xff\x06" + vlq(len(label)) + label.encode()))
midi = chunk(b"MThd", pack(">HHH", 1, len(names) + 1, PPQ)) + track("Night Current", meta)
for i, name in enumerate(names):
    channel = 9 if i < 7 else i - 7
    notes = []
    for a, b, part, n, v in events:
        if part == i:
            notes.extend([(a, bytes([144 + channel, n, v])), (b, bytes([128 + channel, n, 0]))])
    midi += track(name, notes)
(OUT / "Night Current.mid").write_bytes(midi)
