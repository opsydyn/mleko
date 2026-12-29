"""Verify the demo and compare three views of the same three overlapping bars."""
import argparse
import json
import math
from pathlib import Path
import runpy
import subprocess
import wave

reel = runpy.run_path(str(Path(__file__).with_name('jam-reel.py')))
measure, write = reel['measure'], reel['write']


def compare(folder):
    cues = json.loads((folder / 'Cues.json').read_bytes())
    take = json.loads((folder / 'Direct-Duet.take.json').read_bytes())
    bars = cues['bars']
    assert take['monitor'] == cues['events'] and len(take['moves']) == cues['moves']
    assert all(a['human'] == (b['role'] == 'response') for a, b in zip(bars, bars[1:]))
    overlaps = [b['bar'] for b in bars if b['human'] and b['role'] == 'response']
    assert set((33, 34, 35)) <= set(overlaps)
    rate = cues['rate']
    start, end = bars[32]['frame'], bars[35]['frame']
    report = dict(levels={}, overlaps=overlaps, first_input_frame=cues['first_input_frame'],
                  first_player_sample=cues['first_player_sample'], bars=[33, 35], comparison=[])
    clips = []
    for name in ['Player', 'Astra', 'Direct-Duet']:
        path = folder / (name + '.wav')
        report['levels'][name] = measure(path)
        assert report['levels'][name]['dbtp'] <= -1
        with wave.open(str(path)) as wav:
            assert wav.getframerate() == rate == 48000 and wav.getsampwidth() == 3
            assert wav.getnchannels() == 1 and wav.getnframes() == cues['frames']
            wav.setpos(start)
            raw = wav.readframes(end - start)
        pcm = [int.from_bytes(raw[i:i+3], 'little', signed=True) for i in range(0, len(raw), 3)]
        # Preserve the synth state at the join, with two milliseconds of edge taper.
        for i in range(96):
            pcm[i] = round(pcm[i] * i / 95)
            pcm[-1-i] = round(pcm[-1-i] * i / 95)
        part = folder / (name + '-33-35.wav')
        write(part, b''.join(v.to_bytes(3, 'little', signed=True) for v in pcm))
        clips.append((name, part, pcm, measure(part)))

    target = math.floor(10 * min(-23, *(m['lufs'] - m['dbtp'] - 1.5 for _, _, _, m in clips))) / 10
    result = bytearray()
    for name, part, pcm, original in clips:
        if result:
            result.extend(bytes(3 * rate // 4))
        gain = target - original['lufs']
        for _ in range(3):
            scale = 10 ** (gain / 20)
            raw = b''.join(round(v * scale).to_bytes(3, 'little', signed=True) for v in pcm)
            write(part, raw)
            level = measure(part)
            if abs(level['lufs'] - target) <= 0.04:
                break
            gain += target - level['lufs']
        assert level['dbtp'] <= -1 and abs(level['lufs'] - target) <= 0.04
        report['comparison'].append(dict(voice=name, start_s=len(result) / (rate * 3),
                                         gain_db=gain, levels=level))
        result.extend(raw)
    write(folder / 'Three-Views.wav', result)
    (folder / 'Listening.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report['comparison']))
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', folder / 'Direct-Duet.wav',
                    '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=Direct Duet',
                    '-metadata', 'album=ACID PAL 3.55', folder / 'Direct Duet.mp3'], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    compare(parser.parse_args().folder.resolve())
