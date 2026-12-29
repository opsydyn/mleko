"""Verify a full song through MCP, human review simulation and exact offline restore."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave

from mcp_arrange import BINARY, propose


def run(*args):
    return subprocess.check_output([BINARY, *args], text=True)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new report and unapproved project directory')
    out = parser.parse_args().output.resolve()
    out.mkdir(parents=True, exist_ok=False)
    score = Path(__file__).resolve().parents[1] / 'compositions/ap-001/the-harmonica.json'
    packet = propose(score, 'director', dict(
        operation_id='mirage', first=81, later=True, seed=142, contour='retreat',
        note='Bring Signals forward. Let Mirage close down before Pursuit enters.'))
    review = out / 'Signals.review.json'
    review.write_text(json.dumps(packet, indent=2) + '\n')
    project = out / 'song'

    def history(root, *args):
        return json.loads(run('history', root, *args))

    original = history(project, 'init', score)
    base = original['head']
    write = ['--actor', 'fixture', '--expect', base]
    history(project, 'checkpoint', 'original', *write, '--id', 'mark')
    staged = history(project, 'stage', review, *write, '--id', 'stage')
    candidate = out / 'Signals.json'
    run('history', project, 'export', candidate, '--candidate', staged['id'])
    before = out / 'Original.json'
    run('history', project, 'export', before)
    require(before.read_bytes() == score.read_bytes(), 'import or staging changed the score')
    require(before.read_bytes() != candidate.read_bytes(), 'proposal left the song unchanged')

    # Only the disposable copy exercises acceptance. Leave the audition project pending.
    with tempfile.TemporaryDirectory() as work:
        scratch = Path(work) / 'test'
        shutil.copytree(project, scratch)
        args = ['accept', staged['id'], *write, '--id', 'simulated-accept']
        accepted = history(scratch, *args)
        require(accepted['head'] != base and accepted['result'] == staged['result'],
                'the accepted version differs from the auditioned proposal')
        run('history', scratch, 'export', scratch.parent / 'accepted.json')
        require((scratch.parent / 'accepted.json').read_bytes() == candidate.read_bytes(),
                'accepted score did not replay')
        restored = history(scratch, 'restore', 'original', '--actor', 'fixture',
                           '--expect', accepted['head'], '--id', 'return')
        retry = history(scratch, *args)
        require(retry['retry'] and retry['head'] == restored['head'] and
                len({base, accepted['head'], restored['head']}) == 3,
                'lost-response retry reapplied or restore reused an identity')
        status = history(scratch, 'status')
        require(status['changes'] == 4 and status['proposals'][0]['state'] == 'accepted',
                'decision lost when reopening')
        after = scratch.parent / 'restored.json'
        run('history', scratch, 'export', after)
        checks = {}
        for path in (before, after):
            run('midi', 'export', path, path.with_suffix('.mid'), '--channel', '1')
            run('render', path, path.with_suffix('.wav'), '--evolution', '--rate', '48000')
        for suffix in ('.json', '.mid', '.wav'):
            data = before.with_suffix(suffix).read_bytes()
            require(data == after.with_suffix(suffix).read_bytes(), 'mismatch in ' + suffix)
            checks[suffix] = dict(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
        with wave.open(str(before.with_suffix('.wav'))) as wav:
            require((wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) == (1, 3, 48000),
                    'unexpected WAV format')
            frames = wav.getnframes()
    state = history(project, 'status')
    require(state['head'] == base and state['proposals'][0]['state'] == 'pending',
            'the audition copy was changed')
    report = dict(song='The Harmonica', bars=state['bars'], frames=frames,
                  source_revision=state['revision'], matched=checks,
                  simulated_decision_on_disposable_copy=True, audition=state)
    (out / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
    print(f'{frames} mono frames, MIDI and score matched. Audition still pending.')


if __name__ == '__main__':
    main()
