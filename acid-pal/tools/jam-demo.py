"""Reproduce the scripted Jam 01 fixture through stdio. No model or human decisions."""
import argparse
from contextlib import contextmanager
import json
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
PAL = ROOT / 'target/release/acid-pal'
SCORE = ROOT / 'compositions/ap-001/the-harmonica.json'


def hit(bar, step, pitch, gate, accent=False, slide=False):
    note = dict(pitch=pitch, gate=gate, accent=accent, slide=slide)
    return dict(bar=bar, step=step, value={'note': note})


def plans():
    # The last submitted plan appears first on the panel.
    return [
        dict(operation_id='Rattler', curve='ease_in', target=[2290, 0.94, 0.71, 172, 0.89],
             note='Two short notes chase the slide. The filter opens late, then the line drops back into the low D.',
             edits=[hit(82, 6, 38, 3), hit(82, 10, 50, 9, True),
                    hit(83, 7, 38, 3), hit(83, 8, 41, 5, True, True),
                    hit(83, 15, 38, 3, True), hit(84, 3, 38, 3),
                    hit(84, 9, 50, 4, True), hit(84, 16, 45, 6, False, True)]),
        dict(operation_id='Slingshot', curve='smooth', target=[1070, 0.88, 0.6, 462, 0.82],
             note='Hear the high D arrive by slide across bars 82–83, then fall through the answering phrase.',
             edits=[hit(82, 16, 45, 7, False, True), hit(83, 1, 50, 9, True),
                    hit(83, 9, 46, 7, False, True), hit(83, 10, 45, 10, True),
                    hit(84, 11, 41, 7, False, True), hit(84, 12, 38, 8, True)]),
        dict(operation_id='Ghost', curve='ease_out', target=[366, 0.81, None, 330, 0.62],
             note='Keep the long low D. Catch the quiet pickup at the end of bar 82 and the short accented reply at 84.',
             edits=[hit(82, 15, 38, 3), hit(84, 8, 41, 3, True)]),
    ]


@contextmanager
def session(project, pal=PAL):
    with subprocess.Popen([pal, 'mcp', 'jam', project, '--actor', 'jam-demo'],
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
        yield call


def long_arc(folder):
    """Rehearse two 64-bar arrangements on a fresh song without voting."""
    folder.mkdir()
    project = folder / 'start'
    subprocess.check_output([PAL, 'history', project, 'init', SCORE])
    with session(project) as call:
        before = call('jam_history')
        pins = dict(head=before['head'], tip=before['tip'], first=41, last=48)
        plans = []
        for name, values in [('Dusk', (65, 25, 30, 78)), ('Flare', (95, 75, 85, 12))]:
            brief = dict(zip(('tension','density','aggression','restraint'), values))
            view = call('jam_context', first=1, last=4,
                        direction=dict(**brief, motif=81, length=4, arc_bars=64))
            arc = view['result']['direction']
            assert arc['span'] == [1,64] and (arc['first'],arc['last']) == (41,48)
            plan = arc['plan']
            plan['operation_id'] = name
            check = call('jam_rehearse', **pins, plan=plan)['result']['plans'][0]
            assert len(check['other_scenes']) == 7
            (folder/f'{name}.json').write_text(json.dumps(dict(arc=arc, rehearsal=check), indent=2))
            plans.append(plan)
        batch = call('jam_submit', **pins, batch_id='long-arc', plans=plans)['result']
        assert batch['status'] == 'awaiting_human_review' and before == call('jam_history')
        shutil.copyfile(batch['file'], folder/'LongArc.history.json')


def splice(folder, history):
    """Add a third ending and combine pending scenes on disposable descendants."""
    folder.mkdir()
    def load(name, source):
        project = folder/name
        subprocess.check_output([PAL, 'history', project, 'import', source])
        return project
    with session(load('start', history)) as call:
        ctx = call('jam_context', first=1, last=4, direction=dict(
            motif=85, length=4, arc_bars=64, tension=50, density=65, aggression=40, restraint=70))
        ending = ctx['result']['direction']['plan']
        ending['operation_id'] = 'Ember'
        pins = dict(head=ctx['head'], tip=ctx['tip'], first=41, last=48)
        call('jam_rehearse', **pins, plan=ending)
        third = call('jam_submit', **pins, batch_id='third', plans=[ending])['result']
    with session(load('sources', third['file'])) as call:
        before = call('jam_history')
        available = {e['event']['plan']['operation_id']: e['event']['plan']
                     for e in before['result']['entries'] if e['event']['kind']=='proposal'}
        names = ['Dusk','Dusk','Dusk','Dusk','Flare','Flare','Flare','Ember']
        refs = [dict(proposal=available[n]['id'], first=available[n]['scenes'][i]['first'])
                for i,n in enumerate(names)]
        plan = dict(operation_id='Nightfall', splice=refs,
                    note='Keep Dusk through the breakdown, open into Flare and bring Ember back for the last eight bars.')
        pins.update(tip=before['tip'])
        check = call('jam_rehearse', **pins, plan=plan)['result']['plans'][0]
        assert check['impact']['names']==names and len(check['transitions'])==9
        sent = call('jam_submit', **pins, batch_id='merge', plans=[plan])['result']
        assert sent['status']=='awaiting_human_review' and before==call('jam_history')
        (folder/'Merge.json').write_text(json.dumps(dict(plan=plan, rehearsal=check), indent=2))
        shutil.copyfile(sent['file'],folder/'Merge.history.json')


def exchange(folder):
    """Simulated votes in a new fixture only. The fourth turn remains pending."""
    folder.mkdir()
    project = folder / 'start'
    def cli(*args):
        return json.loads(subprocess.check_output([PAL, 'history', project, *args]))
    cli('init', SCORE)
    for first in (81, 85, 89, 93):
        span = dict(first=first, last=first+3)
        with session(project) as call:
            view = call('jam_context', **span, respond_to=first-1, memory=True)
            response = view['result']['response']
            (folder/f'{first}.json').write_text(json.dumps(response, indent=2))
            chosen = 'Echo' if first == 81 else response['recommended']
            print(first, chosen, [(r['role'],r['attacks']) for r in response['suggestions']], response['skipped'])
            plan = next(r['plan'] for r in response['suggestions'] if r['role'] == chosen)
            pins = dict(head=view['head'], tip=view['tip'], **span)
            choices = [plan]
            if first == 93:
                plain = call('jam_context', **span, respond_to=first-1)['result']['response']
                choices.insert(0,next(r['plan'] for r in plain['suggestions'] if r['role']==chosen))
            for choice in choices:
                call('jam_rehearse', **pins, plan=choice, memory=True)
            sent = call('jam_submit', **pins, batch_id=f'turn-{first}', plans=choices)['result']
        if first == 93:
            shutil.copyfile(sent['file'], folder/'Exchange.history.json')
            return
        project = folder / f'after-{first}'
        info = cli('import', sent['file'])
        cli('accept', sent['plans'][0]['proposal'], '--expect', info['head'],
            '--actor', 'fixture', '--id', f'simulated-{first}')


def run(folder, previous, response=False, follow=None):
    folder.mkdir()
    project = folder / 'source'
    def cli(*args):
        return subprocess.check_output([PAL, 'history', project, *args])
    if previous:
        cli('import', previous)
    else:
        status = json.loads(cli('init', SCORE))
        cli('checkpoint', 'original', '--expect', status['head'], '--id', 'start', '--actor', 'operator')
    cli('export', folder / 'score.json')
    if not follow and (folder / 'score.json').read_text().strip() != SCORE.read_text().strip():
        raise ValueError('Jam 01 needs the original AP-001 score')
    with session(project) as call:
        old = call('jam_history')
        first = follow + 1 if follow else 81
        span = dict(first=first, last=first+3)
        if follow:
            plain = call('jam_context', **span, respond_to=follow)
            view = call('jam_context', **span, respond_to=follow, performance=True)
            assert plain['tip'] == view['tip']
            (folder/'plain.json').write_text(json.dumps(plain, indent=2))
            before = plain['result']['response']
            after = view['result']['response']
            role = after['recommended']
            assert role and role != before['recommended']
            def select(draft, name):
                return next(item['plan'] for item in draft['suggestions'] if item['role'] == name)
            choices = [select(before, before['recommended']), select(before, role), select(after, role)]
            label = 'Follow' + str(follow)
        else:
            view = call('jam_context', **span, **({'respond_to':80} if response else {}))
            choices = ([item['plan'] for item in view['result']['response']['suggestions']]
                       if response else plans())
            label = 'Response' if response else 'Mirage'
        assert old['tip'] == view['tip'] and view['result']['view'] == 'current'
        pins = dict(head=view['head'], tip=view['tip'], **span)
        rehearsals = [call('jam_rehearse', **pins, plan=p)['result'] for p in choices]
        args = dict(**pins, batch_id=label, plans=choices)
        batch = call('jam_submit', **args)['result']
        assert batch['status'] == 'awaiting_human_review'
        assert call('jam_submit', **args)['result'] == batch
        assert call('jam_history') == old
    exported = Path(batch.pop('file'))
    shutil.copyfile(exported, folder / ((label if follow or response else 'Jam-01') + '.history.json'))
    book = json.loads(exported.read_bytes())
    short = []
    for record, rehearsal, plan in zip(book['changes'][-3:], rehearsals, batch['plans'], strict=True):
        assert record['id'] == plan['proposal']
        assert rehearsal['plans'][0]['levels'] == plan['levels']
        packet = record['request']['action']['review']
        assert packet.pop('base') == (folder/'score.json').read_text().strip()
        short.append(packet)
    for name, body in [('plans', short), ('report', batch), ('tools', tools), ('context', view)]:
        (folder / (name + '.json')).write_text(json.dumps(body, indent=2) + '\n')
    print('Pending', [p['operation_id'] for p in batch['plans']], batch['frames'], 'frames per side')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='New directory for output')
    parser.add_argument('--history', type=Path, help='Optional portable history of the original AP-001')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--follow', type=int, choices=(8,12), help='Compare score and take answers from Conductor.history.json')
    modes.add_argument('--splice', action='store_true', help='Combine LongArc proposals and a new ending')
    modes.add_argument('--long-arc', action='store_true', help='Two pending 64-bar AP-001 arrangements')
    modes.add_argument('--exchange', action='store_true', help='Simulate three decisions on a fresh AP-001 copy')
    modes.add_argument('--response', action='store_true', help='Generate three replies to bar 80')
    args = parser.parse_args()
    if args.follow and not args.history:
        parser.error('--follow needs --history Conductor.history.json')
    if args.splice:
        if not args.history:
            parser.error('--splice needs --history LongArc.history.json')
        splice(args.folder,args.history)
    elif args.long_arc:
        if args.history:
            parser.error('--long-arc only runs on a fresh demo song')
        long_arc(args.folder)
    elif args.exchange:
        if args.history:
            parser.error('--exchange only runs on a fresh demo song')
        exchange(args.folder)
    else:
        run(args.folder, args.history, args.response, args.follow)
