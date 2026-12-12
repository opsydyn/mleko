from probes_balanced import after,here,music
import sys,subprocess
from pathlib import Path
out,pack=map(Path,sys.argv[1:])
(here/'after.mjs').write_text(after)
for index in (8,17):
    live=(music/'live.py').read_text().replace('browser.mjs','after.mjs')
    live=live.replace('1920,3840','3840,').replace("pack,'8'",f"pack,'{index}'")
    live=live.replace('live-{w}',f'live-{index}').replace('waitForTimeout(30000)','waitForTimeout(60000)')
    subprocess.run(['python3','-c',"__file__='live.py'\n"+live,out,pack],cwd=here,check=True)
