"""Reproducible offline Astra protocol demos. Use fixture votes only on disposable copies."""
import argparse
import json
from pathlib import Path
import runpy
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('phase', type=int)
parser.add_argument('folder',type=Path)
parser.add_argument('--pal',type=Path,default=ROOT/'target/release/acid-pal')
args = parser.parse_args()
pal = args.pal.resolve()
out = args.folder.resolve()
demo = runpy.run_path(str(ROOT/'tools/jam-demo.py'))
def session(project):
    return demo['session'](project, pal)
song = out/'lab/song'


def save(name, value):
    (out/name).write_text(json.dumps(value, indent=2)+'\n')


def cli(*parts):
    return subprocess.check_output([pal,*map(str,parts)])


def phase41():
    out.mkdir()
    source=out/'opening'
    cli('history',source,'init',demo['SCORE'])
    initial=out/'Initial.history.json'
    cli('history',source,'export',initial,'--bundle')
    subprocess.run([sys.executable,ROOT/'tools/astra-session.py',out/'lab',initial,
                    '--pal',pal,'--role','partner','--focus','81','84',
                    '--intention','Keep the C to D pickup. Leave a gap before the return.'],check=True)
    def read():
        with session(song) as call:
            return call('jam_history',resume=True)
    view=read()
    assert view==read()
    s=view['result']['session']
    assert s['brief']['same_tip'] and s['phrase']['bars'][0]['bar']==81
    save('41-resume.json',s)


def phase42():
    project=out/'votes'
    cli('history',project,'import',out/'Exchange.history.json')
    def read(**kwargs):
        with session(project) as call:
            return call('jam_context',first=93,last=96,memory=True,**kwargs)['result']['memory']['preferences']
    profile=read()
    assert len(profile['evidence'])==3 and profile==read()
    reset=read(preferences_after=profile['evidence'][0]['decision'])
    assert not reset['counts'] and not read(reviewer='unknown')['evidence']
    assert read()==profile
    save('42-preferences.json',dict(profile=profile,reset=reset))


def phase43():
    fork=runpy.run_path(str(ROOT/'tools/astra-fork.py'))['fork']
    with session(song) as call:
        view=call('jam_context',first=81,last=82,branches=True)
        branches=view['result']['branches']
        assert [x['name'] for x in branches]==['Shade','Trance','Strike']
        sent=call('jam_submit',head=view['head'],tip=view['tip'],first=91,last=92,
                  plans=[x['plan'] for x in branches],batch_id='branches')['result']
        assert call('jam_history')['tip']==view['tip']
    import shutil
    bundle=out/'43-Branches.history.json'
    shutil.copyfile(sent['file'],bundle)
    lineage=[fork(pal,out/x['name'],bundle,p['proposal'])
             for x,p in zip(branches,sent['plans'],strict=True)]
    assert len({x['branch'] for x in lineage})==len({x['candidate'] for x in lineage})==3
    with session(out/'Shade/song') as call:
        assert call('jam_history')['head']==lineage[0]['origin']
    save('43-lineage.json',lineage)


def phase44():
    import shutil
    project=out/'merge'
    status=json.loads(cli('history',project,'import',out/'43-Branches.history.json'))
    ids=[p['proposal'] for p in status['proposals']]
    with session(project) as call:
        view=call('jam_context',first=91,last=92,merge=ids)
        report=view['result']['merge']
        assert report.get('blocked') and report['scenes'][0]['role_conflict']
        save('44-conflict.json',report)
        view=call('jam_context',first=91,last=92,merge=ids[1:])
        report=view['result']['merge']
        save('44-review.json',report)
        assert any(x['scene_settings_differ'] for x in report['scenes'])
        assert len({x['proposal'] for x in report['plan']['splice']})>=2
        sent=call('jam_submit',head=view['head'],tip=view['tip'],first=91,last=92,
                  plans=[report['plan']],batch_id='blend')['result']
        shutil.copyfile(sent['file'],out/'44-Merge.history.json')


def phase45():
    import shutil
    with session(song) as call:
        view=call('jam_context',first=81,last=84,gesture='rise')
        plan=view['result']['gesture']['plan']
        assert plan['edits'] and all(plan['target'])
        sent=call('jam_submit',head=view['head'],tip=view['tip'],first=81,last=84,
                  plans=[plan],batch_id='gesture')['result']
    save('45-Plan.json',plan)
    bundle=out/'45-Gesture.history.json'
    shutil.copyfile(sent['file'],bundle)
    project=out/'gesture'
    cli('history',project,'import',bundle)
    score=out/'gesture.json'
    cli('history',project,'export',score,'--candidate',sent['plans'][0]['proposal'])
    clip=out/'45-Rise.json'
    cli('clip','--first',81,'--last',84,score,clip)
    cli('render','--evolution',clip,out/'45-Rise.wav')


def phase46():
    import wave
    director=runpy.run_path(str(ROOT/'tools/astra-set.py'))
    source=out/'gesture.json'
    for minutes in range(3,8):
        base=json.loads(source.read_text())
        score,phrases=director['arrange'](base,minutes,63)
        assert len(score['performance'])==36*minutes
        assert (score,phrases)==director['arrange'](base,minutes,63)
        assert phrases!=director['arrange'](base,minutes,64)[1]
        path=out/f'sketch{minutes}.json'
        path.write_text(json.dumps(score))
        cli('history',out/f'check{minutes}','init',path)
    folder=out/'46-Set'
    director['rehearse'](pal,source,folder,5,63)
    with wave.open(str(folder/'Set.wav')) as wav:
        assert abs(wav.getnframes()/wav.getframerate()-300)<.1


def phase47():
    folder=out/'46-Set'
    def review(project):
        with session(project) as call:
            return call('jam_context',first=1,last=4,evaluate=True)['result']['evaluation']
    full=review(folder/'song')
    assert full['bars']==180 and full['articulation']['slides'] and len(full['sections'])==8
    flat=json.loads((folder/'Set.json').read_text())
    flat['performance']=[flat['performance'][0]]*180
    path=out/'flat.json'
    path.write_text(json.dumps(flat))
    cli('history',out/'flat','init',path)
    control=review(out/'flat')
    assert control['longest_run']==180 and len(control['listening_checks'])>=2
    save('47-Checks.json',dict(set=full,control=control))


def phase48():
    # Simulated producer actions on a throwaway import only.
    project=out/'timeline'
    def run(*args):
        return json.loads(cli('history',project,*args))
    state=run('import',out/'44-Merge.history.json')
    original=state['head']
    blend=next(p['proposal'] for p in state['proposals'] if p['recipe']['operation_id'].startswith('Blend-'))
    for tag,action,value in [('base','checkpoint','Opening'),('choice','accept',blend),
                             ('mark','checkpoint','DoublePeak'),('back','restore','Opening')]:
        cli('history',project,action,value,'--expect',state['head'],'--actor','fixture','--id',tag)
        state=run('status')
    assert state['head']!=original
    cli('history',project,'export',out/'48-Timeline.history.json','--bundle')
    cli('history',project,'export',out/'restored.json')
    assert json.loads((out/'restored.json').read_text())==json.loads(demo['SCORE'].read_text())


if __name__ == '__main__':
    globals()[f'phase{args.phase}']()
