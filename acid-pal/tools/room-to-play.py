"""Check the two live takes and print bars 25–32 as a level-matched SPACE A/B."""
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
    def read(name):
        return json.loads((folder / name).read_bytes())

    off, on = read('Space-Off.cues.json'), read('Cues.json')
    before, after = read('Space-Off.take.json'), read('Room-to-Play.take.json')
    assert off['mode'] == 3 and on['mode'] == 4
    for key in ['events', 'controls', 'mix', 'route', 'rate', 'frames', 'wav_gain']:
        assert off[key] == on[key], key
    assert before['monitor'] == after['monitor'] == on['events']
    assert before['moves'] == after['moves'] and len(after['moves']) == on['moves']
    assert before['mix'] == after['mix'] == on['mix']
    assert {change['index'] for change in on['mix']} == set(range(11))

    def occupied(score, bar):
        slot = score['performance'][bar - 1]['pattern']
        return {i for i, step in enumerate(score['patterns'][slot - 1]['steps']) if step != 'rest'}

    bars = on['bars']
    starter = read('Starter.json')
    saved = {}
    for a, b in zip(off['bars'], bars, strict=True):
        assert a['space_saved'] == 0 and a['role'] == b['role']
        if b['role'] == 'response' or b['space_saved']:
            # A continuous hold protects a written bar. On replies the
            # comparison is with Astra's actual unthinned answer.
            source = before['score'] if b['role'] == 'response' else starter
            original = occupied(source, b['bar'])
            played = occupied(after['score'], b['bar'])
            assert played <= original and len(original - played) == b['space_saved']
            if b['space_saved']:
                saved[b['bar']] = b['space_saved']
    assert saved[31] and not occupied(after['score'], 31)
    assert sum(b['human'] for b in bars) == sum(b['role'] == 'response' for b in bars)
    report = dict(levels={}, freed_steps=saved, bars=[25, 32], comparison=[])

    # Cut only after the entire performance has rendered. Preserve filter,
    # envelope and held-key state. Use a two-millisecond taper at both edges.
    start, end = bars[24]['frame'], bars[32]['frame']
    rate = on['rate']
    clips = []
    for name in ['Space-Off', 'Room-to-Play']:
        path = folder / (name + '.wav')
        report['levels'][name] = measure(path)
        assert report['levels'][name]['dbtp'] <= -1
        with wave.open(str(path)) as wav:
            assert wav.getframerate() == rate == 48000 and wav.getsampwidth() == 3
            assert wav.getnchannels() == 1 and wav.getnframes() == on['frames']
            wav.setpos(start)
            raw = wav.readframes(end - start)
        samples = [int.from_bytes(raw[i:i+3], 'little', signed=True) for i in range(0, len(raw), 3)]
        for i in range(96):
            samples[i] = round(samples[i] * i / 95)
            samples[-1-i] = round(samples[-1-i] * i / 95)
        part = folder / (name + '-25-32.wav')
        write(part, b''.join(v.to_bytes(3, 'little', signed=True) for v in samples))
        clips.append((name, part, samples, measure(part)))

    target = math.floor(10 * min(-23, *(m['lufs'] - m['dbtp'] - 1.5 for _, _, _, m in clips))) / 10
    reel_pcm = bytearray()
    for name, part, samples, original in clips:
        if reel_pcm:
            reel_pcm.extend(bytes(3 * rate // 4))
        gain = target - original['lufs']
        for _ in range(4):
            scale = 10 ** (gain / 20)
            raw = b''.join(round(v * scale).to_bytes(3, 'little', signed=True) for v in samples)
            write(part, raw)
            level = measure(part)
            if abs(level['lufs'] - target) <= 0.04:
                break
            gain += target - level['lufs']
        assert level['dbtp'] <= -1 and abs(level['lufs'] - target) <= 0.04
        report['comparison'].append(dict(source=name, start_s=len(reel_pcm) / (rate * 3),
                                         gain_db=gain, original=original, levels=level))
        reel_pcm.extend(raw)
    write(folder / 'Space-AB.wav', reel_pcm)
    (folder / 'Listening.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report))
    for source, title in [('Room-to-Play', 'Room to Play'), ('Space-AB', 'Space A-B')]:
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', folder / (source + '.wav'),
                        '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=' + title,
                        '-metadata', 'album=ACID PAL 3.56', folder / (title + '.mp3')], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    compare(parser.parse_args().folder.resolve())
