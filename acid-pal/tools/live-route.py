"""Prepare a pending Astra route and a reproducible listening report for Live Evolve."""
import argparse
import json
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import wave

demo = runpy.run_path(str(Path(__file__).with_name('jam-demo.py')))
measure = runpy.run_path(str(Path(__file__).with_name('jam-reel.py')))['measure']


def inspect(folder, pal):
    report = json.loads((folder/'Cues.json').read_bytes())
    source = folder/'Starter.json'
    route = dict(zip(('from', 'via', 'to'), report['route'], strict=True))
    with tempfile.TemporaryDirectory() as tmp:
        song = Path(tmp)/'song'
        subprocess.check_output([pal, 'history', song, 'init', source])
        with demo['session'](song, pal) as call:
            before = call('jam_history')
            focus = dict(first=1, last=4)
            pins = dict(**focus, head=before['head'], tip=before['tip'])
            plan = call('jam_context', **focus, evolution=dict(**route, motif=1, length=2))['result']['evolution']['plan']
            idea = call('jam_rehearse', **pins, plan=plan)['result']['plans'][0]
            assert idea['impact']['route'] == report['route']
            result = call('jam_submit', **pins, plans=[plan], batch_id='LiveRoute')['result']
            assert result['status'] == 'awaiting_human_review' and before == call('jam_history')
            bundle = folder/'Live-Route.history.json'
            shutil.copyfile(result['file'], bundle)
        status = json.loads(subprocess.check_output([pal, 'history', Path(tmp)/'check', 'import', bundle]))
        assert status['head'] == before['head'] and len(status['proposals']) == 1
        assert status['proposals'][0]['state'] == 'pending'
    take = json.loads((folder/'Live-Evolution.take.json').read_bytes())
    score = take['score']
    played = [score['patterns'][point['pattern'] - 1]['steps'] for point in score['performance']]
    assert played[20] == played[13] and played[48] == played[39]
    path = folder/'Live-Evolution.wav'
    with wave.open(str(path)) as wav:
        assert wav.getnframes() == report['frames'] and wav.getframerate() == report['rate']
        assert wav.getnchannels() == 1 and wav.getsampwidth() == 3
    levels = measure(path)
    assert levels['dbtp'] <= -1
    print('Pending route, exact recalls at 21 and 49, listening levels', levels)
    (folder/'Listening.json').write_text(json.dumps(dict(levels=levels, route=route,
        callbacks=[[14,21],[40,49]], generated_bars=sum(b['generated'] for b in report['bars']),
        recorded_moves=report['moves']), indent=2)+'\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--pal', type=Path, default=demo['PAL'])
    args = parser.parse_args()
    inspect(args.folder.resolve(), args.pal.resolve())
