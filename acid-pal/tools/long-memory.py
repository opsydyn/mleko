"""Verify Long Memory and compare the player's figure with its later returns."""
import argparse
import json
import math
from pathlib import Path
import runpy
import subprocess
import wave

reel = runpy.run_path(str(Path(__file__).with_name('jam-reel.py')))
measure, write = reel['measure'], reel['write']


def row(take, bar):
    score = take['score']
    slot = score['performance'][bar - 1]['pattern']
    return score['patterns'][slot - 1]['steps']


def verify(folder):
    def read(name):
        return json.loads((folder / name).read_bytes())

    off, on = read('Memory-Off.cues.json'), read('Cues.json')
    before, after = read('Memory-Off.take.json'), read('Long-Memory.take.json')
    assert off['mode'] == 4 and on['mode'] == 6
    for key in ['events', 'controls', 'mix', 'route', 'rate', 'frames', 'wav_gain']:
        assert off[key] == on[key], key
    assert before['monitor'] == after['monitor'] == on['events']
    assert before['moves'] == after['moves'] and len(after['moves']) == on['moves']
    assert before['mix'] == after['mix'] == on['mix']
    returns = []
    for a, b in zip(off['bars'], on['bars'], strict=True):
        for key in ['bar', 'frame', 'role', 'style', 'target', 'reason', 'space_saved']:
            assert a[key] == b[key], (b['bar'], key)
        assert a['motif_status'] == [0] * 5
        armed, source, support, quote, total = b['motif_status']
        bar = b['bar']
        assert armed == 1
        if bar >= 6:
            assert (source, support) == (2, 3)
        if quote:
            assert quote == source == 2 and b['reason'] != 'breakdown'
            assert not b['human'] and not on['bars'][bar-2]['human']
            assert not returns or bar - returns[-1] >= 8
            assert row(before, bar) != row(after, bar)
            returns.append(bar)
        else:
            assert row(before, bar) == row(after, bar)
        assert total == len(returns)

    # Confirm the original high-register attacks, including slides and
    # accents, survived the re-articulated and transposed restatements.
    hook = row(after, returns[0])
    assert all(row(after, bar) == hook for bar in returns)
    notes = [(i, s['note']['pitch'], s['note']['accent'], s['note']['slide'])
             for i, s in enumerate(hook, 1) if isinstance(s, dict)]
    assert notes == [(1, 50, True, True), (2, 57, False, False), (5, 53, False, False),
                     (8, 51, True, True), (9, 50, False, False), (14, 45, True, False)]
    assert {25, 49, 65} <= set(returns)
    # These attacks sit within 5 ms of the 52% swung grid. Count distinct
    # calls from the input itself, independent of Astra's status readouts.
    calls = {}
    for bar, following in zip(on['bars'], on['bars'][1:]):
        start, end = bar['frame'], following['frame']
        attacks = [e for e in on['events'] if e['status'] == 0x90 and start <= e['frame'] < end]
        if attacks:
            calls[bar['bar']] = tuple((round(16 * (e['frame'] - start) / (end - start)),
                                       e['pitch'] - attacks[0]['pitch']) for e in attacks)
    assert [bar for bar, call in calls.items() if call == calls[2]] == [2, 4, 5]
    assert len({call for bar, call in calls.items() if 5 < bar < 25}) == 14
    return on, returns


def clip(path, cues, first, last):
    start = cues['bars'][first - 1]['frame']
    end = cues['bars'][last]['frame']
    with wave.open(str(path)) as wav:
        assert wav.getframerate() == cues['rate'] == 48000 and wav.getsampwidth() == 3
        assert wav.getnchannels() == 1 and wav.getnframes() == cues['frames']
        wav.setpos(start)
        raw = wav.readframes(end - start)
    samples = [int.from_bytes(raw[i:i+3], 'little', signed=True) for i in range(0, len(raw), 3)]
    # Keep all preceding filter and oscillator history. Taper only the two
    # milliseconds at each edge of the printed clip to prevent splice clicks.
    for i in range(96):
        samples[i] = round(samples[i] * i / 95)
        samples[-1-i] = round(samples[-1-i] * i / 95)
    return samples


def matched_reel(folder, cues, report, *, takes, selected, label, version):
    for name in takes:
        report['levels'][name] = measure(folder / (name + '.wav'))
        assert report['levels'][name]['dbtp'] <= -1
    # The solo is one bar. Each later pair starts at the returning downbeat
    # and continues into the next bar to hear the phrase rejoin the jam.
    windows = [(takes[1], 2, 2)]
    for first in selected:
        windows.extend((name, first, first + 1) for name in takes)
    clips = []
    for name, first, last in windows:
        samples = clip(folder / (name + '.wav'), cues, first, last)
        out = 'Player-02' if first == 2 else f'{name}-{first}-{last}'
        path = folder / (out + '.wav')
        write(path, b''.join(v.to_bytes(3, 'little', signed=True) for v in samples))
        clips.append((path, samples, measure(path)))

    target = min(-23, *(m['lufs'] - m['dbtp'] - 1.5 for _, _, m in clips))
    target = math.floor(target * 10) / 10
    reel_pcm = bytearray()
    for path, samples, original in clips:
        if reel_pcm:
            reel_pcm.extend(bytes(3 * cues['rate'] // 4))
        gain = target - original['lufs']
        for _ in range(4):
            scale = 10 ** (gain / 20)
            raw = b''.join(round(v * scale).to_bytes(3, 'little', signed=True) for v in samples)
            write(path, raw)
            level = measure(path)
            if abs(level['lufs'] - target) <= 0.04:
                break
            gain += target - level['lufs']
        assert level['dbtp'] <= -1 and abs(level['lufs'] - target) <= 0.04
        report['comparison'].append(dict(clip=path.name, start_s=len(reel_pcm) / (cues['rate'] * 3),
                                         gain_db=gain, original=original, levels=level))
        reel_pcm.extend(raw)
    write(folder / f'{label}-AB.wav', reel_pcm)
    (folder / 'Listening.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report))
    for source, title in [(takes[1], takes[1].replace('-', ' ')), (label + '-AB', label + ' A-B')]:
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', folder / (source + '.wav'),
                        '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=' + title,
                        '-metadata', f'album=ACID PAL {version}', folder / (title + '.mp3')], check=True)


def compare(folder):
    cues, returns = verify(folder)
    report = dict(levels={}, returns=returns, comparison=[])
    matched_reel(folder, cues, report, takes=('Memory-Off', 'Long-Memory'),
                 selected=[25, 49, 65], label='Memory', version='3.57')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    compare(parser.parse_args().folder.resolve())
