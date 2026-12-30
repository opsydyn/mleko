"""Build the portable report only when every live run matches the delivered page."""
import hashlib
import json
from pathlib import Path
import re

root=Path(__file__).resolve().parents[1]
e=root/'evidence'
build=(e/'conductor-build.log').read_text()
player=hashlib.sha256((root/'dist/Carbon-Conductor.html').read_bytes()).hexdigest()
def require(value, label):
    if not value:
        raise SystemExit('Cannot certify '+label)
def read(name, bound=True):
    result=json.loads((e/(name+'.json')).read_text())
    if bound:
        require(result['playerSHA256']==player,'a different player in '+name)
    require(not result.get('errors') and not result.get('requests'),name)
    return result

blood=re.search(r'passed=(\d+) failed=0 skipped=0 refused=0',build)
node=re.search(r'ℹ pass (\d+)\s+ℹ fail 0\s+ℹ cancelled 0\s+ℹ skipped 0',build)
require(blood and node and 'Parity passed' in build and 'ok: 0 lint findings' in build,'engine build')
runs=[read('endurance-'+i) for i in 'AB']
for i,run in enumerate(runs):
    require(run['leader']=='AB'[i] and run['checks'] and all(run['checks'].values()),'loop playback')
    # Exclude decisions and wraps in the lookahead queue from the timeline.
    run['decisions']=[d for d in run['decisions'] if d['sec']<=run['seconds']]
    run['wrapsHeard']=run['decisions'][-1]['loop']
    require(run['wrapsHeard']>0,'a completed leader loop')
    del run['history']
laps=json.loads((e/'conductor-laps.json').read_text())
require(len(laps)==6 and all(x['seconds']==1800 and x['curveError']<1e-8 for x in laps),'simulated wraps')
studio=read('conductor-studio')
routing=read('conductor-routing')
surface=read('conductor-surface')
require(studio['choices']==['dawn','dusk','both','rest','auto','focus','other','scene'] and
        studio['scene']['sources']==[1,2,1,3] and studio['stem']['by']==1 and
        studio['conduct']['rules'][3]['priority']==.74,'draft assignments')
require(len(routing['routes'])==4 and routing['key']['beat']==4.25 and routing['key']['mix']==.22,
        'timeline and signals')
require(len(surface['widths'])>=11 and surface['scenes']==16 and surface['touchPriority']==.8 and
        not surface['stats']['misses'],'editor gestures and live apply')
hardware=read('conductor-hardware')
touch=read('conductor-touch')
panel=read('conductor-panel')
modes=read('conductor-modes')
require(len(modes['drafts'])==7 and modes['restoredTimbre'],'editor modes')
require(panel['panelControls']==15 and panel['interlocks']==['beat','phrase','key','timbre']
        and panel['editor']['transients']==.731 and panel['switches']['stops']==0
        and panel['switches']['locked'] and panel['live']['locked'] and not panel['paused']['misses']
        and touch['touchFormants']==.65,'synchronisation and Timbre controls')
require(hardware['mounts']==44 and hardware['live']['locked'] and not hardware['live']['misses']
        and hardware['live']['stopped']==0 and hardware['unintendedStarts']==0,'Effect Knobs controls')
require(len(touch['faderWidths'])==6 and touch['autoTaps']==24 and touch['touchGain']==.7 and not touch['stats']['misses'],'touch control')
decks=read('conductor-decks')
performance=read('conductor-performance')
tuning=read('conductor-tune')
meters=read('conductor-meters')
require(len(decks['meters'])==4 and decks['independentSpeeds']==[1.08,.92] and
        len(decks['jog'])==2 and all(abs(d['quarter']-.45)<.025 for d in decks['jog']) and
        not decks['stats']['misses'] and decks['paused']==[[0,0],[0,0]],'deck controls')
require(len(performance['decks'])==2 and not performance['stats']['misses'] and
        performance['playing']['lock']=='locked','live touch controls')
require(meters['comparedSamples']==384000 and meters['meteredMaxError']<=4*2**-23 and
        len(meters['readings'])>=15 and all(r['error']<1e-5 for r in meters['readings']),'deck levels')
samples=sum(len(c['centsError']) for r in tuning['runs'] for c in r['checks'])
require(samples>=12 and tuning['maxAbsCents']<2,'pitch accuracy')
files=read('conductor-files')
mix=read('conductor-mix')
recovery=read('conductor-recovery')
ui=read('conductor-player')
undo=read('conductor-undo')
require(ui['undoSteps']==2 and undo['cycles']==12,'pad and precise edit order')
cold=read('conductor-cold',False)
soak=read('conductor-soak',False)
require(len(files['drops'])>=10 and not files['stats']['misses'],'import')
require(recovery['brief']['misses']==0 and recovery['expired']['misses']==recovery['stats']['misses']==1
        and recovery['audit']['started']==recovery['audit']['ended']
        and recovery['audit']['late']==recovery['audit']['trimmed']==recovery['queuedAfterPause']==0,
        'timer recovery')
restart=recovery['expired']
require(len(restart['starts'])==16 and len(set(restart['starts']))==1
        and max(abs(x-y) for x,y in zip(restart['held'],restart['scheduled']))<1e-6,
        'scheduled restart positions')
require(len(ui['sizes'])>=29 and not ui['stats']['misses'] and ui['droppedFiles']==2,'editor')
require(cold['extraStartupMs']>=240 and all(x['tiles']['minMarginMs']>0 and x['stats']['misses']==0
        for x in [cold,soak]),'cold start and live schedule')
require(all(mix[m]['clippedFrames']==0 for m in ['adaptive','fixed']) and mix['matchedClockRows']==2000,'stereo output')
summary=dict(studioWidths=len(surface['widths']),scenes=surface['scenes'],choices=len(studio['choices']),pitch=tuning['maxAbsCents'],measurements=samples,levels=len(meters['readings']),
             mixerDecks=hardware['mounts'],panel=panel['panelControls'],drafts=len(modes['drafts']),touch=len(touch['faderWidths']),wraps=sum(x['wraps'] for x in laps),blood=int(blood[1]),node=int(node[1]),mix=mix,files=len(files['drops']),sizes=len(ui['sizes']),
             delay=cold['extraStartupMs'],recovery=recovery,player=player,runs=runs)
page=(root/'tools/endurance.html').read_text()
raw=json.dumps(summary,separators=(',',':'),allow_nan=False).replace('<',r'\u003c')
page=page.replace('{{LOGO}}',(root/'assets/wordmark.svg').read_text()).replace('{{DATA}}',raw)
(e/'Endurance.html').write_text(page)
print('Report built for',player)
