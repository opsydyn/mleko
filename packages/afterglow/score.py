"""Afterglow • 138 BPM • A minor. Positions in bars and sixteenth notes."""
from pathlib import Path
from struct import pack

OUT = Path("dist")
OUT.mkdir(exist_ok=True)
PPQ, BPM, END = 960, 138, 966 * 960
names = ["Kick", "Clap", "Snare", "Closed hat", "Open hat", "Ride", "Bongo",
         "Undercurrent", "Glasshouse", "Dew", "Piano", "Strings", "Gate",
         "Afterglow", "Double", "Answer", "Sea"]
events = []
sections = {0:"Mix in", 16:"Offbeat", 32:"Glasshouse", 48:"First light",
            64:"Lift", 80:"Horizon", 96:"Piano", 112:"Orchestra", 128:"Ascent",
            144:"Afterglow", 160:"Open sky", 176:"Still water", 192:"Reunion",
            208:"High tide", 224:"Mix out", 240:"Decay"}

# Each line is two bars. The long note on the second downbeat answers the pickup.
# The final G sharp on the dominant resolves to A as the phrase turns over.
theme = [
 [(0,69,5),(6,76,3),(10,72,3),(14,71,2),(16,69,9),(26,72,2),(29,76,3)],
 [(0,77,6),(7,76,2),(10,72,4),(16,69,7),(24,67,3),(28,69,3)],
 [(0,67,5),(6,76,3),(10,72,3),(14,74,2),(16,76,8),(26,79,2),(29,76,3)],
 [(0,74,7),(8,71,3),(12,69,3),(16,67,10),(28,69,2),(30,72,2)],
 [(0,74,5),(6,81,3),(10,77,3),(14,76,2),(16,74,9),(26,77,2),(29,74,3)],
 [(0,72,6),(7,71,2),(10,69,4),(16,76,8),(25,72,3),(29,76,3)],
 [(0,77,5),(6,81,3),(10,79,3),(14,76,2),(16,77,8),(25,76,3),(29,72,3)],
 [(0,71,6),(7,74,2),(10,76,4),(16,71,6),(23,69,3),(27,68,4)]]
# Bass roots and close voicings over the bass.
changes = [(33,[57,60,64,71]), (29,[53,60,65,69]), (36,[55,60,64,67]),
           (31,[55,59,62,69]), (38,[53,57,62,65]), (33,[52,57,60,64]),
           (29,[53,57,60,65]), (28,[52,56,59,64])]
answers = [[64,67,64],[60,65,64],[60,64,67],[62,59,55],
           [65,69,65],[64,60,57],[60,65,69],[64,62,59]]

def hit(part, step, note, length, v):
    a = round((16*bar + step)*240)
    events.append((a, a+round(length*240), part, note, v))

for bar in range(240):
    p, phrase = bar%16, (bar%16)//2
    root, chord = changes[phrase]
    if bar == 223:
        root, chord = changes[0]
    if bar < 32 or bar >= 224:
        root, chord = changes[0]
    peak = 144 <= bar < 176 or 192 <= bar < 224
    air = 96 <= bar < 144 or 176 <= bar < 192
    rolling = bar in (31,47,63,79,95,159,175,207,223)
    # Exposed piano and the progressively revealed hook.
    if bar%2 == 0:
        if air:
            for j,n in enumerate([root+12, *chord[:3]]):
                hit(10,j*.105,n,14,78-j*5)
            hit(10,16,root+19,10,55)
        if 48 <= bar < 224:
            for j,n in enumerate(chord):
                if 96 <= bar < 104 and j>0:
                    continue
                hit(11,0,n,15.7 if bar==222 else 26 if bar in (142,190) else 31.8,
                    38 if 96 <= bar < 104 else 97 if air else 73)
        if 32 <= bar < 96 or peak or 120 <= bar < 142:
            for n in chord:
                hit(12,0,n+12,15.7 if bar==222 else 31.85,78 if peak else 66)
        # High tide extends the fifth into an extra crest, then resolves over E.
        line = theme[phrase]
        if bar == 218:
            line = [(0,72,6),(7,71,2),(10,69,4),(16,76,5),(22,79,2),(25,81,6)]
        if bar == 222:
            line = [(0,71,6),(7,74,2),(10,76,4),(16,71,5),(22,68,2),(25,69,6)]
        for s,n,d in line:
            if bar in (142,190) and s>=22:
                continue
            accent = 114 if s in (0,16) else 98
            if 96 <= bar < 128 or 176 <= bar < 192:
                hit(10,s,n,d*.99,accent-5)
            if peak or 128 <= bar < 144:
                hit(13,s,n,d*.966,accent)
            if 192 <= bar < 224:
                hit(14,s,n+12,d*.92,80 if bar < 208 else 95)
            if 48 <= bar < 96 and (s < 14 or (bar>=80 and s<22)):
                hit(9,s,n+12,d*.78,accent-8)
        if 160 <= bar < 176 or 192 <= bar < 224:
            for j,n in enumerate(answers[phrase]):
                hit(15,[4,18,26][j],n,[9,7,5][j],84 if bar<208 else 106)
                if bar>=208:
                    hit(15,[4,18,26][j],n+12,[9,7,5][j],69)
    if bar == 223:
        for n in chord:
            hit(11,0,n,15.6,90)
            hit(12,0,n+12,15.6,82)
    if bar in (0,16,32,48,64,80,96,112,144,160,176,192,208,224):
        hit(16,0,60,34,102)
    if bar in (28,60,92,128,156,184,204,220):
        hit(16,0,72,{128:248,184:120}.get(bar,62),105)
    if 136 <= bar < 144 or 188 <= bar < 192:
        start=136 if bar<144 else 188
        u=(bar-start)/(144-start if bar<144 else 192-start)
        for k in range(32):
            if bar in (143,191) and k>=16:
                break
            if k%(4 if u<.5 else 2 if bar not in (143,191) else 1)==0:
                hit(2,k*.5,38,.43,int(38+u*68+k*.35))
    for s in range(16):
        if rolling and s>=12:
            if s==12 or s==14 or s==15:
                hit(2,s,38,.7,70+3*s)
            continue
        if not air:
            if s%4==0:
                hit(0,s,36,1,123 if s==0 else 119)
            if 8<=bar<236 and s in (4,12):
                hit(1,s+.035,39,1,104)
            if s%4==2 and bar<238:
                hit(4,s,46,1.52,94+4*(s%8==2))
            if 4<=bar<236 and s%2:
                hit(3,s+.028,42,.55,(52 if s%4==1 else 75)+bar%6)
            if (64<=bar<96 or peak) and s%4==0:
                hit(5,s,51,2,72 if bar<208 else 92)
            if 12<=bar<232 and s in ([3,7,14] if bar%2 else [3,10,15]):
                hit(6,s,63 if s==3 else 64,.8,74+s)
            if 16<=bar<232 and s%4==2:
                hit(7,s,root,1.84,117)
                if bar>=32:
                    hit(7,s,root+12,1.18,64)
            if 32<=bar<224:
                degree=[0,2,1,2,3,2,1,2,0,2,1,3,2,1,2,3][s]
                hit(8,s,chord[degree]+(12 if s%4==0 or bar%8==7 else 0),.81,
                    [96,59,81,69][s%4])
        elif (120<=bar<143 or 184<=bar<191) and s%2==0:
            hit(8,s,chord[[0,2,1,3][s//2%4]]+12,1.15,74)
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
        (0, b"\xff\x58\x04\x04\x02\x18\x08"), (0, b"\xff\x59\x02\x00\x01")]
for bar, label in sections.items():
    meta.append((bar * PPQ * 4, b"\xff\x06" + vlq(len(label)) + label.encode()))
midi = chunk(b"MThd", pack(">HHH", 1, len(names) + 1, PPQ)) + track("Afterglow", meta)
for i, name in enumerate(names):
    channel = 9 if i < 7 else (i - 7 if i < 16 else 10)
    notes = []
    for a, b, part, n, v in events:
        if part == i:
            notes.extend([(a, bytes([144 + channel, n, v])), (b, bytes([128 + channel, n, 0]))])
    midi += track(name, notes)
(OUT / "Afterglow.mid").write_bytes(midi)
