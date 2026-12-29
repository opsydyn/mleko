"""Compare four pending Astra personality proposals on one AP-001 passage.

Uses the local MCP server, Rust Evolution renderer and FFmpeg. No model invocation
or producer vote is needed. The output directory must be new.
"""
import argparse
import json
import math
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import wave

DEMO = runpy.run_path(str(Path(__file__).with_name('jam-demo.py')))
AUDIO = runpy.run_path(str(Path(__file__).with_name('jam-reel.py')))
SPAN = dict(first=49, last=56)
STYLES = dict(hypnotic='Hypnotic', industrial='Industrial',
              psychedelic='Psychedelic', peak_time='Peak-Time')
RATE = 48000


def articulation(bars):
    lines = [[step['note'] for step in bar if isinstance(step, dict)] for bar in bars]
    notes = [note for line in lines for note in line]
    return dict(attacks=len(notes), attacks_per_bar=[len(line) for line in lines],
                accents=sum(n['accent'] for n in notes), slides=sum(n['slide'] for n in notes),
                ties=sum(bar.count('tie') for bar in bars),
                mean_gate_twelfths=round(sum(n['gate'] for n in notes) / len(notes), 2))


def match(folder, work, rows):
    # Only one constant gain per print. Lower the shared target if any print
    # needs extra true peak headroom.
    target = min(-23, *(r['native']['lufs'] - r['native']['dbtp'] - 1.6
                        for r in rows.values()))
    target = math.floor(target * 10) / 10
    reel = bytearray()
    unique = set()
    for name, row in rows.items():
        path = folder / f'{name}.wav'
        gain = target - row['native']['lufs']
        for _ in range(3):
            subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-y',
                            '-i', work / path.name, '-af', f'volume={gain}dB',
                            '-c:a', 'pcm_s24le', path], check=True)
            measured = AUDIO['measure'](path)
            if abs(measured['lufs'] - target) < .05:
                break
            gain += target - measured['lufs']
        assert abs(measured['lufs'] - target) < .05 and measured['dbtp'] <= -1.4
        with wave.open(str(path)) as src:
            assert (src.getframerate(), src.getnchannels(), src.getsampwidth()) == (RATE, 1, 3)
            frames = src.getnframes()
            pcm = src.readframes(frames)
        unique.add(pcm)
        if reel:
            reel.extend(bytes(RATE * 3 // 2))
        row.update(start_seconds=round(len(reel) / (3 * RATE), 5), frames=frames,
                   gain_db=round(gain, 3), matched=measured)
        reel.extend(pcm)
        print(name, row['start_seconds'], measured, flush=True)
    assert len(unique) == len(STYLES) and len({r['frames'] for r in rows.values()}) == 1
    AUDIO['write'](folder / 'Personalities.wav', reel)
    return target


def render(folder, pal):
    def cli(*args):
        return subprocess.check_output([pal, *map(str, args)])

    rows = {}
    phrases = set()
    source = DEMO['SCORE']
    folder.mkdir(mode=0o700)
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        song = work / 'song'
        cli('history', song, 'init', source)
        cli('history', song, 'export', work / 'before.json', '--bundle')
        # Collect four independent reviews on a disposable copy. Each MCP
        # submission still contains just one plan and no producer decision.
        gallery = work / 'gallery'
        cli('history', gallery, 'import', work / 'before.json')
        with DEMO['session'](song, pal) as call:
            before = call('jam_history')
            pins = dict(head=before['head'], tip=before['tip'], **SPAN)
            for style, name in STYLES.items():
                view = call('jam_context', personality=style, **SPAN)
                assert view == call('jam_context', personality=style, **SPAN)
                choice = view['result']['personality']
                plan = choice['plan']
                assert len(plan['target']) == 5 and None not in plan['target']
                heard = call('jam_rehearse', plan=plan, **pins)['result']['plans'][0]
                assert heard['live_notes']
                sent = call('jam_submit', plans=[plan], batch_id=name, **pins)['result']
                assert sent['status'] == 'awaiting_human_review'
                assert call('jam_history') == before

                bundle = folder / f'{name}.history.json'
                shutil.copyfile(sent['file'], bundle)
                proposal = sent['plans'][0]['proposal']
                project = work / name
                status = json.loads(cli('history', project, 'import', bundle))
                assert status['head'] == pins['head']
                assert [(p['proposal'], p['state']) for p in status['proposals']] == [(proposal, 'pending')]
                review = work / f'{name}.review.json'
                cli('history', project, 'export', review, '--review', proposal)
                cli('history', gallery, 'stage', review, '--expect', pins['head'],
                    '--actor', 'audition', '--id', name)
                staged = json.loads(cli('history', gallery, 'status'))['proposals'][-1]
                assert staged['candidate'] == status['proposals'][0]['candidate']
                assert staged['state'] == 'pending'
                score = work / f'{name}.json'
                cli('history', project, 'export', score, '--candidate', proposal)
                clip = folder / score.name
                cli('clip', '--first', SPAN['first'], '--last', SPAN['last'], score, clip)
                data = json.loads(clip.read_text())
                bars = [data['patterns'][b['pattern'] - 1]['steps'] for b in data['performance']]
                assert len(bars) == SPAN['last'] - SPAN['first'] + 1
                phrases.add(json.dumps(bars, sort_keys=True))
                native = work / f'{name}.wav'
                cli('render', '--evolution', clip, native)
                rows[name] = dict(personality=style, profile=choice['profile'], proposal=proposal,
                                  gallery_proposal=staged['proposal'],
                                  curve=plan['curve'], target=plan['target'],
                                  articulation=articulation(bars), native=AUDIO['measure'](native))
        assert len(phrases) == len(STYLES)
        cli('history', song, 'export', work / 'after.json', '--bundle')
        assert (work / 'before.json').read_bytes() == (work / 'after.json').read_bytes()
        gallery_status = json.loads(cli('history', gallery, 'status'))
        assert gallery_status['head'] == pins['head']
        assert len(gallery_status['proposals']) == len(STYLES)
        cli('history', gallery, 'export', folder / 'Personalities.history.json', '--bundle')
        target = match(folder, work, rows)
    report = dict(source=source.name, **SPAN, voice='evolution', rate=RATE,
                  target_lufs=target, gap_seconds=.5, styles=rows)
    (folder / 'Comparison.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--pal', type=Path, default=DEMO['PAL'])
    args = parser.parse_args()
    render(args.folder.resolve(), args.pal.resolve())
