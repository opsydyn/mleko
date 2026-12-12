from pathlib import Path
import sys
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'mleko-display'))
from probes import after, music
baseline=after.replace('48768','48769').replace('&aa=display','')
candidate=after.replace('5a7f3253bedc46bd8ffdc75eee1df8ca8c291e5446a9063d44c498ba4afe4d13','ba460a5a71b8f163ffd9ae3c3e6a13882ac2ef5b3d8260aafabcc9d0487e8275')
candidate=candidate.replace('&aa=display','&scale=waves').replace('k3(f,we)','k3(f,Ee)').replace('(we.set(','(Ee.set(').replace('ye.step','be.step').replace('ye.reset','be.reset')
focus=[2,1,0,19,8,17]
def widths(i):
    return [3840,2560,1920,1280] if i in focus else [3840,1920]
