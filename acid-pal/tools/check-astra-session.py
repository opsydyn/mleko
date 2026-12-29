"""Verify the generated session with the local MCP server. Never dispatch a model."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import tomllib

TOOL = Path(__file__).with_name('astra-session.py')
TOOLS = ['jam_context', 'jam_history', 'jam_rehearse', 'jam_submit']


def check(history, check_codex, performance=False, evolution=False):
    with tempfile.TemporaryDirectory() as work:
        place = Path(work)/'Astra Lab'
        context = dict(first=1, last=1, memory=True, performance=performance)
        options = []
        if evolution:
            route = {'from': 'hypnotic', 'via': 'psychedelic', 'to': 'peak_time', 'motif': 49, 'length': 2}
            context.update(first=49, last=56, evolution=route)
            options = ['--focus', '49', '56', '--evolution', 'hypnotic', 'psychedelic',
                       'peak_time', '--motif', '49', '2']
            for invalid in (options[:-3], options + ['--personality', 'industrial'],
                            options + ['--focus', '49', '51'], options + ['--motif', '49', '3'],
                            options + ['--evolution', 'industrial', 'peak_time', 'peak_time']):
                result = subprocess.run([sys.executable, TOOL, place, history, *invalid], capture_output=True)
                assert result.returncode == 2 and not place.exists()
        subprocess.run([sys.executable, TOOL, place, history, *options], check=True, stdout=subprocess.DEVNULL)
        skill = place/'player/.agents/skills/acid-pal-jam/SKILL.md'
        assert skill.read_bytes() == (TOOL.parents[1]/'integrations/astra-6.3/acid-pal-jam/SKILL.md').read_bytes()
        config = place/'player/.codex/config.toml'
        meta = tomllib.loads(config.read_text())['mcp_servers']['acid_pal']
        assert meta['args'][-1] == 'astra-6-3' and Path(meta['command']).is_absolute()
        if check_codex:
            # Exercise the installed client's config parser without accessing the user's settings.
            cfg = json.loads(subprocess.check_output(
                ['codex', 'mcp', 'get', 'acid_pal', '--json'],
                env={**os.environ, 'CODEX_HOME': str(config.parent)}, cwd=place/'player'))
            assert cfg['transport']['command'] == meta['command']
            assert cfg['transport']['args'] == meta['args']
        packets = [
            dict(id=1, method='initialize', params=dict(protocolVersion='2025-11-25', capabilities={},
                                                       clientInfo=dict(name='profile-check', version='1'))),
            dict(method='notifications/initialized'),
            dict(id=2, method='tools/list', params={}),
            dict(id=3, method='tools/call', params=dict(name='jam_history', arguments={'resume': True})),
            dict(id=4, method='tools/call', params=dict(name='jam_context', arguments=context))
        ]
        wire = ''.join(json.dumps(dict(**p, jsonrpc='2.0')) + '\n' for p in packets)
        replies = subprocess.check_output([meta['command'], *meta['args']], input=wire, text=True)
        result = [json.loads(r)['result'] for r in replies.splitlines()]
        assert [t['name'] for t in result[1]['tools']] == TOOLS
        response = result[1]['tools'][0]['inputSchema']['properties']['respond_to']
        assert response['type'] == 'integer' and response['minimum'] == 1 and response['maximum'] == 256
        direction = result[1]['tools'][0]['inputSchema']['properties']['direction']
        assert set(direction['required']) == {'tension', 'density', 'aggression', 'restraint'}
        assert all(direction['properties'][key]['maximum'] == 100 for key in direction['required'])
        c = result[-1]['structuredContent']
        assert c['actor'] == 'astra-6-3'
        assert c['tip'] == json.loads(history.read_bytes())['tip']
        assert c['head'] == result[-2]['structuredContent']['head']
        assert c['result']['phrase']['bars'][0]['bar'] == context['first']
        brief = result[-2]['structuredContent']['result']['session']['brief']
        assert brief['same_tip'] and brief['same_head']
        if evolution:
            assert brief['evolution'] == route == c['result']['evolution']['plan']['evolution']
            assert 'personality' not in brief and (brief['first'], brief['last']) == (49, 56)
            # The operator's file is editable. The server must check it independently.
            session = place/'song/session.json'
            valid = json.loads(session.read_text())
            for invalid in ({'personality': 'industrial'}, {'evolution': dict(route, motif=0)}):
                session.write_text(json.dumps(valid | invalid))
                rejected = subprocess.check_output([meta['command'], *meta['args']], input=wire, text=True)
                assert json.loads(rejected.splitlines()[2])['result']['isError']
            session.write_text(json.dumps(valid))
            print('Eight-scene route survived operator setup, MCP resume and drafting.')
        else:
            assert 'evolution' not in brief
        if performance:
            take = c['result']['performance']
            assert take['requested_complete'] and len(take['gestures']) == 1
            assert 0 < len(take['highlights']) <= 3
            print('Recorded gestures and ranked highlights available.')
        memory = c['result']['memory']
        assert len(memory['examples']) <= 16
        assert all(e['outcome'] in ('accepted', 'rejected') for e in memory['examples'])
        repertoire = memory['repertoire']
        assert len(repertoire['motifs']) <= 6 and len(repertoire['arrangements']) <= 4
        assert all(m['accepted'] > 0 for m in repertoire['motifs'])
        assert all(a['source']['outcome'] == 'accepted' for a in repertoire['arrangements'])
        assert all(v['outcome'] == 'rejected' for v in repertoire['rejected'])
        print('Four tools, actor, exact history tip, recent decisions and repertoire matched.')
        bad = Path(work)/'unchanged'
        r = subprocess.run([sys.executable, TOOL, bad, history, '--after', history], capture_output=True)
        assert r.returncode and not bad.exists()
        print('Unchanged return refused before installing session.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('history', type=Path)
    parser.add_argument('--codex', action='store_true', help='Exercise codex mcp get in an isolated home')
    source = parser.add_mutually_exclusive_group()
    source.add_argument('--performance', action='store_true', help='Require an active recording with at least one complete sounding bar')
    source.add_argument('--evolution', action='store_true', help='Exercise a 64-bar personality transition on The Harmonica')
    args = parser.parse_args()
    check(args.history, args.codex, args.performance, args.evolution)
