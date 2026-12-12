"""Record animation callbacks alongside queue submissions without changing the scheduler."""
from pathlib import Path
import subprocess
import sys

here = Path(__file__).resolve().parent
out, pack = [Path(x).resolve() for x in sys.argv[1:]]
source = (here.parent/"music-4.1.8/live.py").read_text().replace("browser.mjs","after.mjs")
source = source.replace("1920,3840","3840,").replace("window.clock=[]","""window.clock=[]
    window.callbacks=[]
    function observe(time){
      window.callbacks.push(time)
      window.nextObservation=requestAnimationFrame(observe)
    }
    window.nextObservation=requestAnimationFrame(observe)""")
source = source.replace("const {tick,width,height}", """cancelAnimationFrame(window.nextObservation)
    const {tick,width,height}""").replace("return {tick,width,height,", "return {tick,width,height,callbacks:window.callbacks,submits:window.clock,")
for i in (8,17):
    code = source.replace("pack,'8'",f"pack,'{i}'").replace("live-{w}",f"pacing-{i}")
    subprocess.run(["python3","-c","__file__='live.py'\n"+code,out,pack],cwd=here,check=True)
