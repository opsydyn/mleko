"""Replay a saved performance through Astra's local MCP contract on a disposable song."""
import argparse
import json
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile

demo = runpy.run_path(str(Path(__file__).with_name('jam-demo.py')))


def inspect(folder, pal):
    take = (folder/'Adaptive.take.json').read_text()
    score = json.loads(take)['score']
    project = dict(format='acid-pal/chain-project/1', name='Adaptive',
                   score=json.dumps(score), take=take, alternate=None,
                   phrase=None, review=None, sideB=False, bar=1, first=1,
                   last=4, step=1, lane=0, seed=63, pattern=7,
                   held=[None]*5, curve='smooth', eco=False, small=False)
    path = folder/'Adaptive.chain.json'
    path.write_text(json.dumps(project))
    reports = []
    with tempfile.TemporaryDirectory() as work:
        song = Path(work)/'song'
        subprocess.check_output([pal, 'history', song, 'init', path])
        with demo['session'](song, pal) as call:
            before = call('jam_history')
            for bar in (4, 12, 16, 20):
                span = dict(first=bar+1, last=bar+4)
                view = call('jam_context', **span, performance=True, memory=True,
                            respond_to=bar)['result']['response']
                direction = view['live_direction']
                report = dict(bar=bar, motion=view['motion'], direction=direction)
                print(bar, view['motion']['contour'], direction['role'], flush=True)
                if not direction['wait']:
                    pins = dict(head=before['head'], tip=before['tip'], **span)
                    plan = direction['plan']
                    assert plan['target'] == [None]*5
                    check = call('jam_rehearse', **pins, plan=plan)['result']['plans'][0]
                    assert check['live_notes']
                    report['rehearsal'] = check
                    sent = call('jam_submit', **pins, plans=[plan],
                                batch_id=f'answer-{bar}')['result']
                    assert sent['status'] == 'awaiting_human_review'
                    shutil.copyfile(sent['file'], folder/f'Answer-{bar}.history.json')
                reports.append(report)
            assert before == call('jam_history')
    assert reports[0]['motion']['contour'] == 'rise'
    assert reports[1]['motion']['contour'] == 'neutral'
    assert min(reports[1]['motion']['phrase_activity']) >= 88
    assert reports[-1]['motion']['contour'] == 'ease'
    assert [r['direction']['role'] for r in reports] == ['Build', 'Release', 'Build', 'Release']
    assert all('rehearsal' in r for r in reports)
    (folder/'Directions.json').write_text(json.dumps(reports, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--pal', type=Path, default=demo['PAL'])
    args = parser.parse_args()
    inspect(args.folder.resolve(), args.pal.resolve())
