"""Capture the actual graph callback timestamps and submissions on the same timeline."""
from pathlib import Path
import json
import subprocess
import sys

here = Path(__file__).resolve().parent
out, pack = [Path(x).resolve() for x in sys.argv[1:3]]
build = sys.argv[3]
music = here.parent / "music-4.1.8"
browser = (music / "browser.mjs").read_text()
digest = "dc3f06dd3f9b9cc11aca00ac2e0237eae6f89e10604a04774692fad6dc60a865"
anchor = "function Ne(e){ge&&!he&&("
if build == "before":
    browser = browser.replace("127.0.0.1:48768", "127.0.0.1:48769")
elif build == "after":
    digest = "b986ebb429e24d66faee50ec0565e3d0d5eb43c2aaa94cb6104ff70c3a8f6fb7"
else:
    raise ValueError(build)
browser = browser.replace("a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c",digest)
browser = browser.replace("profile=authentic","profile=enhanced").replace("k3(m,we)","k3(f,we)")
injection = [anchor, anchor.replace("{","{window.callbacks?.push(e);")]
browser = browser.replace('["k3(f,we)",',json.dumps(injection)+',\n      ["k3(f,we)",')
source = (music / "live.py").read_text().replace("(here/'browser.mjs').read_text()",repr(browser))
source = source.replace("1920,3840","3840,").replace("window.clock=[]","window.clock=[];window.callbacks=[]")
source = source.replace("return {tick,width,height,", "return {tick,width,height,callbacks:window.callbacks,submits:window.clock,")
source = source.replace("waitForTimeout(30000)", "waitForTimeout(60000)")
for i in (8,17):
    name = f"{build}-{i}"
    code = source.replace("pack,'8'",f"pack,'{i}'").replace("live-{w}",name)
    subprocess.run(["python3","-c","__file__='live.py'\n"+code,out,pack],cwd=here,check=True)
    data = json.loads((out/f"{name}.json").read_text())
    print(name, len(data["callbacks"]), len(data["submits"]), flush=True)
