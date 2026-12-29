"""Build a fresh 144 BPM rehearsal from an AP-001 family score. Keep four-bar gestures together."""
import argparse
import json
from math import sin, pi
from pathlib import Path
from random import Random
import subprocess


def arrange(score, minutes, seed):
    bars, sections = score['performance'], score['sections']
    if minutes not in range(3,8) or len(bars)!=192 or len(sections)!=8 or score['locked']:
        raise ValueError('Use 3–7 minutes and an unlocked eight-section AP-001 score')
    rng = Random(seed)
    result, markers, sources = [], [], []
    # Each minute holds nine four-bar phrases. Preserve the entrance and exit
    # of each section, especially the Mirage pickup and the closing silence.
    for section, intensity in zip(sections,[.42,.68,.91,.35,.73,.86,1,.25],strict=True):
        start=section['first']-1
        count=(section['last']-start)//4
        length=round(section['last']*minutes*9/192)-len(sources)
        if count<2 or length<2:
            raise ValueError('Section too short for a call and answer')
        markers.append(dict(name=section['name'],first=len(result)+1,last=len(result)+4*length))
        for i in range(length):
            index=round(i*(count-1)/(length-1))
            if 0<i<length-1 and rng.random()<.45:
                index=max(0,min(count-1,index+rng.choice([-1,1])))
            pos=start+4*index
            sources.append(pos+1)
            for step, bar in enumerate(bars[pos:pos+4]):
                arc=sin(pi*(4*i+step)/(4*length-1))
                push=intensity*arc
                result.append(dict(bar,
                    cutoff_hz=min(4800,round(bar['cutoff_hz']*(.82+.65*push))),
                    resonance=round(min(.956,.94*bar['resonance']+.11*push),4),
                    env_mod=round(min(.96,.86*bar['env_mod']+.2*push),4),
                    decay_ms=round(bar.get('decay_ms',score['patch']['decay_ms'])*(1.12-.25*push)),
                    accent=round(min(.98,.91*bar['accent']+.15*push),4)))
    return dict(score,bpm=144,revision=0,performance=result,sections=markers), sources


def rehearse(pal, source, folder, minutes, seed):
    score, phrases=arrange(json.loads(source.read_text()),minutes,seed)
    folder.mkdir(mode=0o700)
    path=folder/'Set.json'
    path.write_text(json.dumps(score,indent=2))
    project=folder/'song'
    def run(*args):
        return subprocess.check_output([pal,*args]).decode()
    run('history',project,'init',path)
    run('history',project,'export',folder/'Set.history.json','--bundle')
    report=run('render','--evolution',path,folder/'Set.wav')
    (folder/'Cue.json').write_text(json.dumps(dict(minutes=minutes,seed=seed,
        source_bars=phrases,sections=score['sections'],render=report),indent=2))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--minutes',type=int,default=5,choices=range(3,8))
    parser.add_argument('--seed',type=int,default=63)
    parser.add_argument('--pal',type=Path,default=Path(__file__).resolve().parents[1]/'target/release/acid-pal')
    args=parser.parse_args()
    rehearse(args.pal,args.source,args.folder,args.minutes,args.seed)
