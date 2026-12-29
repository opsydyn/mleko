"""Ask the local Rust MCP server for one review, leaving the project unchanged."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

BINARY = Path(__file__).resolve().parents[1] / 'target/release/acid-pal'


def propose(score, actor, recipe):
    with tempfile.TemporaryDirectory() as work:
        project = Path(work)/'review'
        subprocess.run([BINARY, 'branch', project, 'init', score], check=True)
        with subprocess.Popen([BINARY, 'mcp', 'serve', project, '--actor', actor],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as server:
            def call(method, params, ident=None):
                message = dict(jsonrpc='2.0', method=method, params=params)
                if ident is not None:
                    message['id'] = ident
                print(json.dumps(message), file=server.stdin, flush=True)
                if ident is None:
                    return
                reply = json.loads(server.stdout.readline())
                if reply.get('id') != ident or 'error' in reply:
                    raise RuntimeError(reply)
                result = reply['result']
                if result.get('isError'):
                    raise RuntimeError(result['content'][0]['text'])
                return result.get('structuredContent', result)

            call('initialize', dict(protocolVersion='2025-11-25', capabilities={},
                 clientInfo=dict(name='Chain', version='1')), 1)
            call('notifications/initialized', {})
            inspect = dict(name='studio.inspect', arguments={})
            main = call('tools/call', inspect, 2)
            result = call('tools/call', dict(name='arrangement.propose',
                          arguments=dict(recipe, expected=main['revision'])), 3)
            if (result['status'] != 'awaiting_human_review' or
                    call('tools/call', inspect, 4) != main):
                raise RuntimeError('The proposal changed main.')
            return result['review']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('score', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--actor', default='codex')
    parser.add_argument('--operation-id', default='pressure-01')
    parser.add_argument('--first', type=int, default=13)
    parser.add_argument('--later', action='store_true')
    parser.add_argument('--seed', type=int, default=303)
    parser.add_argument('--contour', choices=['rise', 'retreat'], default='rise')
    parser.add_argument('--note', default='Move Break ahead of Drop. Open the filter and push accents into the return.')
    args = vars(parser.parse_args())
    source, dest, actor = args.pop('score'), args.pop('output'), args.pop('actor')
    packet = propose(source, actor, args)
    with dest.open('x') as out:
        json.dump(packet, out, indent=2)
        out.write('\n')
    print(dest, packet['recipe'])
