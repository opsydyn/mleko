from pathlib import Path
import sys
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'mleko-display'))
from probes import after, music
baseline=after.replace('48768','48769').replace('&aa=display','')
candidate=after.replace('5a7f3253bedc46bd8ffdc75eee1df8ca8c291e5446a9063d44c498ba4afe4d13','8aa1a2ee23f84faf53db7fbf2a16dc69436a91d74f2c68503efdce38eed18b30')
candidate=candidate.replace('&aa=display','&scale=reference').replace('k3(f,we)','O3(f,Te)').replace('(we.set(','(Te.set(').replace('ye.step','be.step').replace('ye.reset','be.reset')
focus=[2,1,0,19,8,17]
def widths(i):
    return [3840,2560,1920,1280] if i in focus else [3840,1920]
