"""Compare full-resolution output from both builds using the same music and preset."""
import json
from pathlib import Path
import subprocess
import sys

here = Path(__file__).resolve().parent
scratch, pack = map(Path,sys.argv[1:])
report = {}
for build in ["before","after"]:
    path = here if build=="after" else here.parent/"music-4.1.8"
    src = (path/"browser.mjs").read_text()
    if build=="before":
        src = src.replace("127.0.0.1:48768","127.0.0.1:48769")
    src = src.replace("n % 4 === 0","[0,29,59,89,119,239,359,479].includes(n)")
    # Hash the entire raw GPU surface on the browser side, including alpha.
    src = src[:src.index("          const px =")] + """
          const digest=await crypto.subtle.digest("SHA-256",buf.getMappedRange())
          buf.unmap()
          await window.save(new Uint8Array(digest).toBase64())
""" + src[src.index("        }\n      }\n      await dev.queue.onSubmittedWorkDone()"):]
    for w in [1920,3840]:
        result = subprocess.run(["node","--input-type=module","-",scratch,pack,"8",str(w),"480"],
            cwd=here,input=src.encode(),stdout=subprocess.PIPE,check=True)
        assert len(result.stdout)==256
        report[f'{build}-{w}'] = [result.stdout[i:i+32].hex() for i in range(0,256,32)]
print(json.dumps(report,indent=2))
