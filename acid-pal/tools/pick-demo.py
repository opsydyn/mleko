"""Combine two pairs of Jam 01 proposals through stdio. No model or human decisions."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
PAL = ROOT / 'target/release/acid-pal'
SCORE = ROOT / 'compositions/ap-001/the-harmonica.json'


def picks(previous):
    ids = {r['request']['operation_id']: r['id'] for r in json.loads(previous.read_bytes())['changes']}
    return [dict(operation_id='GhostLift', notes=ids['Ghost'], automation=ids['Rattler'],
                 lanes=[True,True,True,True,True],
                 note='Ghost pickup with the late Rattler sweep. Hear the filter open at bar 84.'),
            dict(operation_id='SoftLanding', notes=ids['Slingshot'], automation=ids['Ghost'],
                 lanes=[True,True,False,True,True],
                 note='Slingshot slides with Ghost cutoff, resonance, decay and accent. Listen across bars 82 and 83.')]


def run(folder, previous, arc=False, performance=False, direction=False):
    folder.mkdir()
    project = folder / 'source'
    def cli(*args):
        return subprocess.check_output([PAL, 'history', project, *args])
    cli('import', previous)
    if direction:
        name = 'Directions'
        first, last = 5, 8
    elif performance:
        name = "Afterglow"
    elif arc:
        fixture = json.loads((SCORE.parent / 'the-harmonica.arc.json').read_bytes())
        first, last = fixture['first'], fixture['last']
        plans = [fixture['plan']]
        name = 'Undertow'
    else:
        first, last = 81, 84
        plans = picks(previous)
        name = 'Pick'
    cli('export', folder / 'score.json')
    if not (performance or direction) and (folder / 'score.json').read_text().strip() != SCORE.read_text().strip():
        raise ValueError('Jam 01 needs the original AP-001 score')
    with subprocess.Popen([PAL, 'mcp', 'jam', project, '--actor', 'jam-demo'],
                          text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
        def request(method, params, notify=False):
            body = dict(jsonrpc='2.0', method=method, params=params)
            if not notify:
                body['id'] = 1
            print(json.dumps(body), file=proc.stdin, flush=True)
            if not notify:
                return json.loads(proc.stdout.readline())['result']

        def call(name, **args):
            result = request('tools/call', {'name': name, 'arguments': args})
            if result['isError']:
                raise ValueError(result['content'][0]['text'])
            return result['structuredContent']

        request('initialize', {'protocolVersion': '2025-11-25', 'capabilities': {},
                               'clientInfo': {'name': 'Jam 01 fixture', 'version': '1'}})
        request('notifications/initialized', {}, True)
        tools = request('tools/list', {})['tools']
        assert len(tools) == 4
        old = call('jam_history')
        if direction:
            profiles = {'Hush': (30, 15, 20, 85), 'Surge': (90, 90, 90, 10)}
            drafts = {}
            plans = []
            for label, values in profiles.items():
                brief = dict(zip(('tension', 'density', 'aggression', 'restraint'), values))
                view = call('jam_context', first=first, last=last, direction=dict(brief, motif=14, length=2))
                draft = view['result']['direction']
                assert draft['span'] == [1, 16] and view['tip'] == old['tip']
                draft['plan']['operation_id'] = label
                drafts[label] = draft
                plans.append(draft['plan'])
            assert sum(drafts['Hush']['attacks_per_bar']) < sum(drafts['Surge']['attacks_per_bar'])
            (folder/'directions.json').write_text(json.dumps(drafts, indent=2))
        elif performance:
            survey = call('jam_context', first=1, last=2, performance=True)
            take = survey['result']['performance']
            (folder / 'survey.json').write_text(json.dumps(take, indent=2))
            pick = next((h for h in take['highlights'] if len(h.get('suggestions', [])) == 2), None)
            if pick is None:
                raise ValueError('No matching two-bar highlight supports both drafts. Check the promotion and free pattern slots.')
            first, last = pick['first'], pick['last']
            plans = [entry['plan'] for entry in pick['suggestions']]
            view = call('jam_context', first=first, last=last, performance=True)
            assert view['result']['performance']['highlights'] == take['highlights']
            (folder / 'passage.json').write_text(json.dumps(view['result']['performance'], indent=2))
        else:
            view = call('jam_context', first=first, last=last)
        assert old['tip'] == view['tip'] and view['result']['view'] == 'current'
        pins = dict(head=view['head'], tip=view['tip'], first=first, last=last)
        rehearsals = [call('jam_rehearse', **pins, plan=p)['result'] for p in plans]
        args = dict(**pins, batch_id=name, plans=plans)
        batch = call('jam_submit', **args)['result']
        assert batch['status'] == 'awaiting_human_review'
        assert call('jam_submit', **args)['result'] == batch
        assert call('jam_history') == old
    exported = Path(batch.pop('file'))
    shutil.copyfile(exported, folder / f'{name}.history.json')
    book = json.loads(exported.read_bytes())
    assert book['changes'][:-len(plans)] == json.loads(previous.read_bytes())['changes']
    for record, rehearsal, plan in zip(book['changes'][-len(plans):], rehearsals, batch['plans'], strict=True):
        assert record['id'] == plan['proposal']
        assert rehearsal['plans'][0]['levels'] == plan['levels']
        if direction:
            assert plan['other_scenes'] == rehearsal['plans'][0]['other_scenes']
        if arc:
            assert plan['other_scenes'] == rehearsal['plans'][0]['other_scenes']
            assert len(plan['other_scenes']) == 3
    (folder / 'report.json').write_text(json.dumps(batch, indent=2))
    print(folder / f'{name}.history.json')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('previous', type=Path)
    parser.add_argument('--arc', action='store_true', help='Rehearse the four-scene Undertow arrangement')
    parser.add_argument('--performance', action='store_true', help='Rehearse the top eligible recorded motif and stage two alternatives')
    parser.add_argument('--direction', action='store_true', help='Compare two 16-bar directions using Recorded-Jam.history.json')
    args = parser.parse_args()
    if sum([args.performance, args.arc, args.direction]) > 1:
        parser.error('Choose one demo')
    run(args.folder, args.previous, args.arc, args.performance, args.direction)
