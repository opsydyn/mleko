"""Produce AP-001 Chain review packets through the local MCP server. No decisions."""
from pathlib import Path
import json
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
pal = root / 'target/release/acid-pal'
source = root / 'compositions/ap-001/the-harmonica.json'


def proposals(folder):
    (folder/'history').mkdir()
    (folder/'base.json').write_bytes(source.read_bytes())
    with subprocess.Popen([pal, 'mcp', 'serve', folder, '--actor', 'director'],
                          text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
        def request(method, params, notify=False):
            body = {'jsonrpc': '2.0', 'method': method, 'params': params}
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
                               'clientInfo': {'name': 'ACID PAL review set', 'version': '1'}})
        request('notifications/initialized', {}, True)
        main = call('studio.inspect')
        assert main['revision'] == 66 and main['operations'] == 0
        pattern = call('pattern.read', branch='main', pattern=13)
        assert pattern['bars'] == [81,82,83,85,86,89,90,93,97,99]

        def plan(name, note, **change):
            result = call('song.propose', expected=66, operation_id=name, note=note, change=change)
            assert result['status'] == 'awaiting_human_review'
            packet = result['review']
            assert packet.pop('base') == source.read_text().strip()
            return packet

        steps = pattern['steps']
        steps[5] = {'note': {'pitch': 38, 'gate': 3, 'accent': False, 'slide': False}}
        steps[13] = {'note': {'pitch': 41, 'gate': 8, 'accent': True, 'slide': True}}
        steps[14] = {'note': {'pitch': 38, 'gate': 5, 'accent': False, 'slide': False}}
        answer = {'note': {'pitch': 50, 'gate': 10, 'accent': True, 'slide': False}}
        plans = [
            plan('late-answer', 'A new pattern answers the long notes with a short pickup and a falling slide.',
                 kind='pattern', bar=93, scope='local', steps=steps),
            plan('five-lanes', 'Open the filter over four bars, shorten the decay and bring the accents forward.',
                 kind='automation', first=81, last=84, curve='smooth', target=[1420,0.91,0.6,280,0.87]),
            plan('octave-lift', 'Lift the phrase an octave at bar 89, then fall back to the original register.',
                 kind='transform', bar=89, scope='local', change={'kind':'transpose','semitones':12}),
            plan('13-shared', 'Slide up to an accented D on step 10 in all ten uses of pattern 13.',
                 kind='step', bar=81, scope='shared', step=10, value=answer),
            plan('81-only', 'Hear the higher accented landing once. Bar 82 returns to the original low phrase.',
                 kind='step', bar=81, scope='local', step=10, value=answer),
        ]
        assert call('studio.inspect') == main
        return plans


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as work:
        print(json.dumps(proposals(Path(work)), indent=2))
