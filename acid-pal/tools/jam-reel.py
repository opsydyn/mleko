"""Print the four Jam 01 WAVs at native gain and as a loudness-matched reel.
Requires the Chain Studio build, Node 24, Python 3 and FFmpeg.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import wave

ROOT = Path(__file__).resolve().parents[1]


def measure(path):
    report = subprocess.run(['ffmpeg', '-hide_banner', '-nostdin', '-i', path,
                             '-af', 'loudnorm=I=-23:TP=-1.5:LRA=11:print_format=json',
                             '-f', 'null', '-'], capture_output=True, check=True, text=True)
    stats, _ = json.JSONDecoder().raw_decode(report.stderr[report.stderr.rindex('{'):])
    return {'lufs': float(stats['input_i']), 'dbtp': float(stats['input_tp'])}


def write(path, raw):
    with wave.open(str(path), 'wb') as audio:
        audio.setparams((1, 3, 48000, 0, 'NONE', ''))
        audio.writeframes(raw)
    with wave.open(str(path), 'rb') as audio:
        assert audio.readframes(audio.getnframes()) == raw


def run(history, folder, mode):
    options = [f'--{mode}'] if mode else []
    subprocess.run(['node', ROOT/'player/render-jam.mjs', history, folder, *options], check=True)
    data = json.loads((folder/'Audition.json').read_bytes())
    for name, row in data.items():
        raw = (folder/(name+'.pcm')).read_bytes()
        assert hashlib.sha256(raw).hexdigest() == row['pcm24_sha256']
        path = folder/(name+'.wav')
        write(path, raw)
        row['original_gain'] = measure(path)
    # Use one constant gain per take and leave 1.5 dB true peak headroom.
    target = min(-23, *(row['original_gain']['lufs'] - row['original_gain']['dbtp'] - 1.5
                        for row in data.values()))
    target = math.floor(target * 10) / 10
    reel = bytearray()
    for name, row in data.items():
        raw = (folder/(name+'.pcm')).read_bytes()
        row['start_s'] = round(len(reel)/3/48000, 4)
        gain = target - row['original_gain']['lufs']
        for _ in range(3):
            factor = 10 ** (gain/20)
            scaled = bytearray()
            for pos in range(0, len(raw), 3):
                value = int.from_bytes(raw[pos:pos+3], 'little', signed=True)
                scaled.extend(round(value * factor).to_bytes(3, 'little', signed=True))
            path = folder/(name+'-matched.wav')
            write(path, scaled)
            measured = measure(path)
            if abs(measured['lufs']-target) < 0.05:
                break
            gain += target-measured['lufs']
        assert abs(measured['lufs']-target) < 0.05 and measured['dbtp'] <= -1.4
        row['matched'] = dict(**measured, gain_db=round(gain,3))
        print(name, row['start_s'], row['matched'])
        reel.extend(scaled)
    name = {None: 'Jam-01', 'direction': 'Directions', 'long-arc': 'LongArc'}.get(mode)
    if name is None:
        name = mode.capitalize()
    write(folder/(name + '-Matched.wav'), reel)
    (folder/'Comparison.json').write_text(json.dumps(data, indent=2)+'\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('history', type=Path)
    parser.add_argument('folder', type=Path, help='New directory')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--direction', dest='mode', action='store_const', const='direction', help='Compare the promoted jam, Hush and Surge across bars 1–16')
    modes.add_argument('--afterglow', dest='mode', action='store_const', const='afterglow', help='Compare the promoted jam, Pulse and Rise across bars 13–22')
    modes.add_argument('--follow', type=int, choices=(8,12), help='Compare Conductor replies')
    modes.add_argument('--endings', dest='mode', action='store_const', const='endings', help='Compare only the two endings of Exchange')
    modes.add_argument('--long-arc', dest='mode', action='store_const', const='long-arc', help='Compare Dusk and Flare over 64 bars')
    modes.add_argument('--merge', dest='mode', action='store_const', const='merge', help='Render Nightfall')
    modes.add_argument('--return', dest='mode', action='store_const', const='return', help='Compare final returns')
    modes.add_argument('--drop', dest='mode', action='store_const', const='drop', help='Compare the main drop at bars 45–52')
    modes.add_argument('--exchange', dest='mode', action='store_const', const='exchange', help='Compare fresh and recalled endings')
    modes.add_argument('--response', dest='mode', action='store_const', const='response', help='Compare replies to bar 80')
    args = parser.parse_args()
    run(args.history, args.folder, f'follow{args.follow}' if args.follow else args.mode)
