"""Muted local experiment. Report browser underruns separately from queue starvation."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('report', type=Path)
parser.add_argument('--seconds', type=int, default=10, choices=range(2, 121), metavar='2..120')
parser.add_argument('--frames', type=int, nargs='+', choices=(128, 256, 512), default=[256, 512])
parser.add_argument('--rounds', type=int, default=1)
parser.add_argument('--strict', action='store_true')
args = parser.parse_args()
if args.report.exists() or args.rounds < 1:
    parser.error('Choose a new report and a positive number of rounds')
script = subprocess.check_output(['node', 'lookahead/build.mjs'], text=True)
origin = 'https://localhost/acid-lab'
headers = {'Cross-Origin-Opener-Policy':'same-origin', 'Cross-Origin-Embedder-Policy':'require-corp'}
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
        args=['--disable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'])
    page = browser.new_page()
    page.route('**/*', lambda r: r.fulfill(body='<body></body>', content_type='text/html', headers=headers)
               if r.request.url == origin else r.abort())
    page.goto(origin)
    page.add_script_tag(content=script)
    rows = []
    for rnd in range(args.rounds):
        for size in args.frames:
            for load in (False, True):
                depths = [n for n in (0, 128, 256, 512) if n % size == 0]
                if load != bool(rnd % 2):
                    depths.reverse()
                for ahead in depths:
                    case = dict(size=size, ahead=ahead, seconds=args.seconds, load=load)
                    row = page.evaluate('opts => measure(opts)', case)
                    row['round'] = rnd + 1
                    row['clean'] = all(row[key] == 0 for key in
                                       ('browser_xruns', 'graph_jumps', 'empty_blocks', 'merged'))
                    rows.append(row)
                    print(size, ahead, load, row['browser_xruns'], row['graph_jumps'],
                          row['empty_blocks'], row['median_turn_frames'], flush=True)
                    page.wait_for_timeout(250)
    args.report.write_text(json.dumps(dict(browser=browser.version, seconds=args.seconds, passes=rows), indent=2))
    browser.close()
    if args.strict and not all(r['clean'] for r in rows):
        raise SystemExit('Reliability check failed. See ' + str(args.report))
