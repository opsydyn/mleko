"""Pair the buffered and live chain on Linux JACK, preserving failed probes.

The default requires verified real-time scheduling on a private dummy server.
Use --diagnostic for ordinary scheduling. --server NAME attaches a no-port,
no-autostart client to an operator-selected JACK server without changing it.
"""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def assess(text, status, period, buffered, realtime, external):
    match = re.search(r'jack_chain (\{[^\n]*\})', text)
    row = json.loads(match[1]) if match else None
    server = None if external or row is None else text.count('Process XRun')
    counters = re.findall(r'^cgroup_throttle (\d+) (\d+)$', text, re.MULTILINE)
    throttle = None
    if len(counters) == 2:
        periods, micros = (int(b) - int(a) for a, b in zip(*counters))
        throttle = dict(periods=periods, microseconds=micros)
    ok = bool(row and status == 0 and not server and
              row['buffered'] == buffered and row['period'] == period and
              row['rate'] == 48000 and row['frames'] == 2880000 and
              row['callbacks'] * period == row['frames'] and
              row['launches'] == 35 and row['moves'] == 14064 and
              row['replay_different_samples'] == row['over_budget'] == row['xruns'] == 0 and
              row['gaps_over_2x'] == 0 and
              (not realtime or row['realtime']))
    return dict(period=period, buffered=buffered, exit_code=status,
                server_xruns=server, cgroup_throttle=throttle, measurement=row, passed=ok)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new report directory')
    parser.add_argument('--diagnostic', action='store_true',
                        help='allow non-real-time scheduling for a diagnostic run only')
    parser.add_argument('--server', help='use this running JACK server at its existing period')
    parser.add_argument('--period', type=int, choices=(512, 256))
    args = parser.parse_args()
    if args.server is not None and (not args.server or not args.period):
        parser.error('--server needs a name and --period matching the running server')
    args.output.mkdir(parents=True, exist_ok=False)
    realtime = not args.diagnostic
    rows = []
    periods = [args.period] if args.period else [512, 256]
    report = dict(realtime_required=realtime, server=args.server or 'private dummy',
                  external=bool(args.server), periods=periods, passes=rows,
                  complete=False, passed=False)
    for period in periods:
        for buffered in (True, False):
            name = ('buffered' if buffered else 'live') + '-' + str(period)
            print('Measuring', name, flush=True)
            env = dict(os.environ, ACID_JACK_RT=str(int(realtime)))
            if args.server:
                env.update(JACK_DEFAULT_SERVER=args.server, ACID_TEST_PERIOD=str(period),
                           ACID_TEST_BUFFERED=str(int(buffered)))
                cmd = ['cargo', 'test', '--release', '--locked', '--features', 'arrangement,jack',
                       '--test', 'jack_chain', '--', '--ignored', '--nocapture', '--test-threads=1']
            else:
                cmd = ['bash', 'tools/check-jack.sh',
                       '--chain-buffered' if buffered else '--chain', str(period)]
            run = subprocess.run(cmd, cwd=ROOT, env=env, text=True, stdout=subprocess.PIPE,
                                 stderr=subprocess.STDOUT, errors='replace')
            (args.output / (name + '.log')).write_text(run.stdout)
            row = assess(run.stdout, run.returncode, period, buffered, realtime, bool(args.server))
            rows.append(row)
            report['complete'] = len(rows) == len(periods)*2 and all(r['measurement'] for r in rows)
            report['passed'] = report['complete'] and all(r['passed'] for r in rows)
            (args.output / 'timing.json').write_text(json.dumps(report, indent=2)+'\n')
            print(json.dumps(row), flush=True)
            if not row['measurement']:
                print(run.stdout[-1000:], file=sys.stderr)
                return 2
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
