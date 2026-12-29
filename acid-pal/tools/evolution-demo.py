"""Render two connected Astra 6.3 arcs on one continuous Rust sample clock.

The scripted local MCP client leaves two independent pending reviews. The first
candidate becomes the input score for the second review without recording a vote.
Requires an arrangement build, Python 3 and FFmpeg. Use a fresh output directory.
"""
import argparse
import json
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import wave

TOOLS = runpy.run_path(str(Path(__file__).with_name('personality-demo.py')))
DEMO, RATE = TOOLS['DEMO'], TOOLS['RATE']
ROUTES = [
    {'from': 'hypnotic', 'via': 'industrial', 'to': 'psychedelic', 'motif': 50, 'length': 2},
    {'from': 'psychedelic', 'via': 'hypnotic', 'to': 'peak_time', 'motif': 1, 'length': 2},
]
# Keep the sixteen section keys legible on the compact Effect Knobs deck.
KEYS = ['Pulse', 'Shift', 'Stomp', 'Break 1', 'Hook 1', 'Glide', 'Bloom', 'Echo 1',
        'Reprise', 'Unwind', 'Pulse 2', 'Break 2', 'Hook 2', 'Climb', 'Peak', 'Echo 2']
SCENES = [
    'Hypnotic', 'Into Industrial', 'Industrial', 'First breakdown',
    'First return', 'Into Psychedelic', 'Psychedelic', 'First callback',
    'Psychedelic reprise', 'Into Hypnotic', 'Hypnotic reprise', 'Second breakdown',
    'Second return', 'Into Peak Time', 'Peak Time', 'Last callback',
]


def template():
    # Keep the original saw patch, clock and 128 downbeats. Give the two
    # proposals room in the bank by retaining only the sparse opening line
    # and the two contrasting hook bars at 50 and 51 of The Harmonica.
    score = json.loads(DEMO['SCORE'].read_text())
    bars = score['performance'][:128]
    score['patterns'] = [score['patterns'][bars[i]['pattern'] - 1] for i in (0, 49, 50)]
    for i, bar in enumerate(bars):
        bar['pattern'] = (1, 2, 3, 2)[i % 4]
    # Meet the first arc's final Psychedelic panel on the following downbeat.
    bars[64].update(cutoff_hz=460, resonance=.82, env_mod=.46, decay_ms=456, accent=.49)
    score.update(revision=0, performance=bars,
                 sections=[dict(name=name, first=i * 8 + 1, last=i * 8 + 8)
                           for i, name in enumerate(KEYS)])
    return score


def propose(pal, work, folder, number, source, candidate):
    def history(project, *args):
        return subprocess.check_output([pal, 'history', project, *map(str, args)])

    project = work / f'input-{number}'
    history(project, 'init', source)
    first = 1 + (number - 1) * 64
    focus = dict(first=first, last=first + 7)
    route = ROUTES[number - 1]
    name = f'Evolution-{number}'
    bundle = folder / f'{name}.history.json'
    with DEMO['session'](project, pal) as call:
        before = call('jam_history')
        pins = dict(**focus, head=before['head'], tip=before['tip'])
        view = call('jam_context', **focus, evolution=route)['result']['evolution']
        assert view['span'] == [first, first + 63]
        plan = view['plan']
        assert plan['evolution'] == route
        heard = call('jam_rehearse', **pins, plan=plan)['result']['plans'][0]
        assert len(heard['other_scenes']) == 7
        joins = [j for j in heard['transitions'] if first < j['to'] <= first + 63]
        assert len(joins) == 7 and all(j['incoming_dials'] == j['outgoing_dials'] for j in joins)
        sent = call('jam_submit', **pins, plans=[plan], batch_id=name)['result']
        assert sent['status'] == 'awaiting_human_review'
        assert sent['plans'][0]['impact'] == heard['impact']
        assert before == call('jam_history')
        shutil.copyfile(sent['file'], bundle)
        proposal = sent['plans'][0]['proposal']
    review = work / f'review-{number}'
    status = json.loads(history(review, 'import', bundle))
    assert status['head'] == pins['head']
    assert [(p['proposal'], p['state']) for p in status['proposals']] == [(proposal, 'pending')]
    history(review, 'export', candidate, '--candidate', proposal)
    return dict(history=bundle.name, proposal=proposal, span=view['span'], plan=plan)


def notes(score):
    return [score['patterns'][b['pattern'] - 1]['steps'] for b in score['performance']]


def panel(score, bar):
    point = dict(score['performance'][bar - 1])
    del point['pattern']
    point.setdefault('decay_ms', score['patch']['decay_ms'])
    return point


def report(score, hook, reviews, wav):
    bpm = score['bpm']

    def downbeat(bar):
        # Round absolute positions, as in clock::Plan.
        return ((bar - 1) * 240 * RATE + bpm // 2) // bpm

    with wave.open(str(wav)) as src:
        assert (src.getframerate(), src.getnchannels(), src.getsampwidth()) == (RATE, 1, 3)
        frames = src.getnframes()
        assert frames == downbeat(129)
    levels = TOOLS['AUDIO']['measure'](wav)
    assert levels['dbtp'] <= -1.5
    rows = notes(score)
    hits = [i + 1 for i in range(len(rows) - 1) if rows[i:i + 2] == hook]
    assert {1, 33, 63, 65, 97, 127}.issubset(hits), hits
    assert panel(score, 64) == panel(score, 65)
    cues = []
    for section, scene in zip(score['sections'], SCENES, strict=True):
        first, last = section['first'], section['last']
        frame = downbeat(first)
        cues.append(dict(**section, scene=scene, frame=frame, seconds=round(frame / RATE, 5),
                         opening=panel(score, first), last_downbeat=panel(score, last),
                         **TOOLS['articulation'](rows[first - 1:last])))
    for i in (3, 11):
        assert cues[i]['attacks'] < min(cues[i - 1]['attacks'], cues[i + 1]['attacks'])
    return dict(source=DEMO['SCORE'].name, source_motif=[50, 51], exact_motif_starts=hits,
                voice='evolution', bpm=bpm, swing=score['swing'], rate=RATE,
                frames=frames, seconds=round(frames / RATE, 5), levels=levels,
                reviews=reviews, cues=cues)


def render(folder, pal):
    folder.mkdir(mode=0o700)
    final, wav = folder / 'Evolution.json', folder / 'Evolution.wav'
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        seed, middle = folder / 'Starter.json', work / 'middle.json'
        data = template()
        seed.write_text(json.dumps(data))
        reviews = [propose(pal, work, folder, 1, seed, middle),
                   propose(pal, work, folder, 2, middle, final)]
        score = json.loads(final.read_text())
        first_pass = json.loads(middle.read_text())
        assert score['performance'][:64] == first_pass['performance'][:64]
        assert notes(score)[:64] == notes(first_pass)[:64]
        # Render once on the native clock. One constant trim leaves room for
        # intersample peaks, preserving the differences between scenes.
        raw = work / 'native.wav'
        subprocess.run([pal, 'render', '--evolution', final, raw], check=True)
        native = TOOLS['AUDIO']['measure'](raw)
        gain = min(0, round(-1.8 - native['dbtp'], 2))
        subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-i', raw, '-af',
                        f'volume={gain}dB', '-c:a', 'pcm_s24le', wav], check=True)
    info = report(score, notes(data)[49:51], reviews, wav)
    info.update(native_levels=native, gain_db=gain)
    (folder / 'Cues.json').write_text(json.dumps(info, indent=2) + '\n')
    print(wav, info['seconds'], info['levels'], info['exact_motif_starts'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--pal', type=Path, default=DEMO['PAL'])
    args = parser.parse_args()
    render(args.folder.resolve(), args.pal.resolve())
