"""Prepare an isolated Codex working folder and a sibling, operator-owned song.
No inference, account access, installation or edits to global configuration.
"""
import argparse
import json
from pathlib import Path
import shlex
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / 'integrations/astra-6.3/acid-pal-jam/SKILL.md'
MODEL = 'gpt-6.3-astra'
STYLES = ('hypnotic', 'industrial', 'psychedelic', 'peak_time')


def prepare(folder, history, after, pal):
    if not pal.is_file():
        raise SystemExit('Build acid-pal with --release --locked --features arrangement first.')
    folder = folder.resolve()
    folder.mkdir(mode=0o700, parents=True)
    song = folder / 'song'
    command = [pal, 'history', song, 'import', history]
    if after:
        command.extend(['--after', after])
    imported = subprocess.run(command, capture_output=True, text=True)
    if imported.returncode:
        # Keep any partial import for inspection. Only remove the empty folder we just made.
        if not any(folder.iterdir()):
            folder.rmdir()
        raise SystemExit(imported.stderr.strip())
    status = json.loads(imported.stdout)
    workspace = folder / 'player'
    skill = workspace / '.agents/skills/acid-pal-jam'
    skill.mkdir(parents=True)
    shutil.copyfile(SKILL, skill / 'SKILL.md')
    config = workspace / '.codex/config.toml'
    config.parent.mkdir()
    args = ['mcp', 'jam', str(song), '--actor', 'astra-6-3']
    config.write_text(
        '# Project only. No account or model is selected globally.\n'
        '[mcp_servers.acid_pal]\n'
        f'command = {json.dumps(str(pal), ensure_ascii=False)}\n'
        f'args = {json.dumps(args, ensure_ascii=False)}\n'
        'tool_timeout_sec = 120\n'
    )
    print('Verified', status['bars'], 'bars and', status['changes'], 'history entries.')
    print('Head', status['head'])
    print('Project', workspace)
    print('When the model is available, open a session with')
    print(shlex.join(['codex', '--cd', str(workspace), '--model', MODEL]))
    return status


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='Fresh directory for the operator and agent copies')
    parser.add_argument('history', type=Path, help='Chain Studio history bundle')
    parser.add_argument('--after', type=Path, help='Require this exact outgoing history as an ancestor')
    parser.add_argument('--role', choices=['partner','programmer','performer','arranger','producer'],default='partner')
    style = parser.add_mutually_exclusive_group()
    style.add_argument('--personality', choices=STYLES,
                       help='Preferred musical personality for this session')
    style.add_argument('--evolution', choices=STYLES, nargs=3, metavar=('FROM', 'VIA', 'TO'),
                       help='Develop a motif across eight scenes. Use --focus for the first 4–8 bars.')
    parser.add_argument('--motif', type=int, nargs=2, metavar=('BAR', 'LENGTH'),
                        help='Source bar and length (1 or 2 bars) for --evolution')
    parser.add_argument('--intention', default='Develop the current motif and leave choices pending.')
    parser.add_argument('--focus', type=int, nargs=2, default=[1,1], metavar=('FIRST','LAST'))
    parser.add_argument('--pal', type=Path, default=ROOT/'target/release/acid-pal')
    args = parser.parse_args()
    first,last=args.focus
    if not (0 < first <= last <= 256 and last-first < 8 and 0 < len(args.intention) <= 320):
        parser.error('Choose 1–8 bars and a short intention (1–320 characters).')
    if bool(args.motif) != bool(args.evolution):
        parser.error('Use --motif BAR LENGTH and --evolution FROM VIA TO together.')
    if args.evolution:
        start, middle, end = args.evolution
        motif, length = args.motif
        if start == middle or middle == end:
            parser.error('Choose a different personality at each transition.')
        if last - first < 3 or motif < 1 or length not in (1, 2):
            parser.error('Choose a 4–8 bar focus and a one- or two-bar motif starting at bar 1 or later.')
    pal = args.pal.resolve()
    status = prepare(args.folder, args.history, args.after, pal)
    song = args.folder/'song'
    if last > status['bars']:
        parser.error('Focus outside song. Imported history retained without a brief.')
    if args.evolution and max(first + 8 * (last - first + 1) - 1, motif + length - 1) > status['bars']:
        parser.error('Eight scenes and the motif must fit the song. Imported history retained without a brief.')
    brief = dict(project=status['project'], head=status['head'], tip=status['last_record'] or status['initial'],
                 role=args.role, intention=args.intention, first=first, last=last)
    if args.personality:
        brief['personality'] = args.personality
    if args.evolution:
        brief['evolution'] = {'from': start, 'via': middle, 'to': end, 'motif': motif, 'length': length}
    (song/'session.json').write_text(json.dumps(brief, ensure_ascii=False))
    print('Suggested first prompt')
    print('$acid-pal-jam Resume with jam_history resume=true. Honour the saved role and focus. Study the last decisions.')
    if args.evolution:
        print('Rehearse the saved evolution. Check the breakdown, motif returns and all eight scenes. Leave the proposal pending.')
    else:
        if args.personality:
            print('Use the saved personality for drafts and replies until I ask to switch.')
        print('If there is a recorded performance, find a two-bar hook and rehearse a subtle response and an arrangement. Otherwise give me three answers from sparse to fierce. Leave each pending.')
