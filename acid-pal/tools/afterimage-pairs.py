"""Create two explicitly scripted listening choices in disposable demo histories."""
from pathlib import Path
import argparse
import json
import subprocess
import tempfile


def generate(cli, source, output):
    data = json.loads(source.read_bytes())
    choices = [c for c in data['changes'] if c['request']['action']['kind'] == 'moment']
    assert len(choices) == 2 and all(c['request']['action']['first'] == 41 for c in choices)
    output.mkdir(parents=True, exist_ok=True)
    for side, winner in zip('AB', choices):
        with tempfile.TemporaryDirectory() as work:
            def run(*args):
                return subprocess.check_output([cli, 'history', Path(work)/'song', *args])
            head = json.loads(run('import', source))['head']
            receipt = json.loads(run('prefer', choices[0]['id'], choices[1]['id'], side.lower(),
                                     '--expect', head, '--tip', data['tip'], '--actor', 'demo',
                                     '--id', 'scripted-' + side))
            status = json.loads(run('status'))
            assert head == status['head'] == receipt['head']
            assert status['favourite']['version'] == winner['id']
            assert status['favourite']['bar'] == 41
            path = output / (side + '.history.json')
            run('export', path, '--bundle')
            print(side, status['favourite']['version'], path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--cli', type=Path, default=Path('target/release/acid-pal'))
    args = parser.parse_args()
    generate(args.cli, args.source, args.output)
