"""Replay chapter 18 on each build without concurrent tests."""
from probes_detail import before,after,here,music
import sys,subprocess
from pathlib import Path
out,pack=map(Path,sys.argv[1:])
for label,src in [('approved',before),('detail',after)]:
    (here/'after.mjs').write_text(src)
    live=(music/'live.py').read_text().replace('browser.mjs','after.mjs')
    live=live.replace('1920,3840','3840,').replace("pack,'8'","pack,'17'")
    live=live.replace('live-{w}',f'replay-{label}').replace('waitForTimeout(30000)','waitForTimeout(60000)')
    subprocess.run(['python3','-c',"__file__='live.py'\n"+live,out,pack],cwd=here,check=True)
