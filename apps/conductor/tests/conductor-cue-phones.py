"""Render synthetic stereo probes through the actual Web Audio phones matrix.

No device or music file is used. Quad here verifies four PCM output channels,
not physical jack assignment or driver capability on a particular computer.
"""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
sources = {name: (root / 'src' / name).read_text() for name in ['carbon-transport.mjs', 'carbon-phones.mjs']}
report = {
    'sourceSHA256': {name: hashlib.sha256(code.encode()).hexdigest() for name, code in sources.items()},
    'errors': [], 'requests': []
}

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: report['errors'].append(str(e)))
    page.on('request', lambda r: report['requests'].append(r.url[:80]))
    page.add_script_tag(content='\n'.join(sources.values()).replace('export function ', 'function '))
    report['render'] = page.evaluate("""async () => {
      const sr = 48000, length = 128*100, impulse = 300;
      function assert(value, name) { if (!value) throw Error(name); }
      const A = [true,false], B = [false,true], AB = [true,true];
      const cue = {mode:'cue',pfl:A,level:1};
      function probe(i, channel, n) {
        if (n < impulse) return 0;
        const level = [[.28,-.11],[-.17,.34],[.24,.16]][i][channel];
        return n === impulse ? level : level * Math.sin((n-impulse)*(.08 + .09*i + .03*channel));
      }
      async function render(patch, {channels=2, volume=.72, hot=false, dispose=false, steps=[],
                                    constant=false, clock=sr}={}) {
        const ctx = new OfflineAudioContext(channels,length,clock);
        const output = createCarbonOutput(ctx);
        output.master.gain.value = volume;
        const bus = patch ? createCarbonPhones(ctx, output) : null;
        if (bus) {
          const state = bus.state;
          assert(state.four === (channels === 4) && state.mode === 'main' && state.level === .5 &&
                 state.blend === 0 && !state.pfl.some(Boolean), 'defaults');
          bus.configure(patch);
          const snapshot = bus.state;
          snapshot.pfl[0] = !snapshot.pfl[0];
          assert(snapshot.pfl[0] !== bus.state.pfl[0], 'mutable state escaped');
        }
        for (let i=0;i<3;i++) {
          const source = ctx.createBufferSource();
          source.buffer = ctx.createBuffer(2,length,clock);
          for (let c=0;c<2;c++) {
            const data = source.buffer.getChannelData(c);
            for (let n=0;n<length;n++) data[n] = constant ? .4 : (hot ? 20 : 1)*probe(i,c,n);
          }
          if (i === 2) source.connect(output.master);
          else if (bus) {
            bus.connect(i,source);
            bus.connect(i,source); // an identical Web Audio connection must stay idempotent
          }
          source.start();
        }
        if (dispose) {
          bus.dispose();
          bus.dispose();
          assert(ctx.destination.channelInterpretation === 'speakers', 'destination not restored');
        }
        const pauses = steps.map(([frame]) => ctx.suspend(frame/clock));
        const result = ctx.startRendering();
        for (const [i,[frame,change]] of steps.entries()) {
          await pauses[i];
          assert(Math.round(ctx.currentTime*clock) === frame, 'offline clock');
          bus.configure(change);
          await ctx.resume();
        }
        const buffer = await result;
        return Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
      }
      const errors = {};
      function check(name,actual,expected,tolerance=1e-6) {
        let worst=0;
        assert(actual.length === expected.length,name+' channel count');
        actual.forEach((channel,c)=>{
          for (let n=0;n<length;n++) worst = Math.max(worst,Math.abs(channel[n]-expected[c][n]));
        });
        assert(worst <= tolerance,name+' error '+worst);
        errors[name] = worst;
      }
      const first = channels => channels[0].findIndex(x=>Math.abs(x)>1e-5);
      const combine = (a,b,wa,wb)=>a.map((ch,c)=>ch.map((x,n)=>wa*x+wb*b[c][n]));
      const mono = pair => pair[0].map((x,n)=>(x+pair[1][n])/2);
      const zero = [new Float32Array(length),new Float32Array(length)];
      const main = await render(null), a = await render(cue), b = await render({...cue,pfl:B});
      const delay = first(main)-impulse;
      assert(delay >= 0 && first(a)-impulse === delay && first(b)-impulse === delay, 'look-ahead');
      const ref = i => zero.map((ch,c)=>ch.map((_,n)=>probe(i,c,n-delay)));
      check('mainDefault',await render({}),main,0);
      check('mainPflOn',await render({pfl:AB,blend:.32,level:1}),main,0);
      check('cueA',a,ref(0));
      check('cueB',b,ref(1));
      check('cueBoth',await render({...cue,pfl:AB}),combine(a,b,.5,.5));
      check('cueDefaultLevel',await render({mode:'cue',pfl:A}),combine(a,zero,.5,0));
      check('cueMasterMuted',await render(cue,{volume:0}),a,0);
      check('cueNeither',await render({mode:'cue'}),zero,0);
      check('cueMuted',await render({...cue,level:0}),zero,0);
      check('cueReference',await render({...cue,blend:1}),main,0);
      check('cueBlend',await render({...cue,blend:.25,level:.8}),combine(a,main,.6,.2));
      check('split',await render({...cue,mode:'split'}),[mono(a),mono(main)]);
      check('splitNoPfl',await render({mode:'split'}),[zero[0],mono(main)]);
      check('quad',await render({...cue,mode:'four'},{channels:4}),[...main,...a],0);
      check('quadLevel',await render({...cue,mode:'four',level:0},{channels:4}),[...main,...zero],0);
      check('quadBackToMain',await render({...cue,mode:'four'},{channels:4,steps:[[128*30,{mode:'main'}]]})
          .then(pair=>pair.map(ch=>ch.map((x,n)=>n>128*36?x:0))),
          [...main,...zero].map(ch=>ch.map((x,n)=>n>128*36?x:0)),0);
      check('disposed',await render(cue,{dispose:true}),main,0);
      check('quadDisposed',await render({...cue,mode:'four'},{channels:4,dispose:true}),
            await render(null,{channels:4}),0);
      const peak = Math.max(...(await render(cue,{hot:true})).flatMap(ch=>Array.from(ch,Math.abs)));
      assert(peak>.8 && peak<1,'phones clipping '+peak);
      const before = new OfflineAudioContext(2,128,sr);
      const bus = createCarbonPhones(before,createCarbonOutput(before));
      const initial = JSON.stringify(bus.configure(cue));
      const invalid = [{mode:'four'},{mode:'bogus'},{pfl:[true]},{pfl:[false,0]},{level:1.1},{blend:NaN}];
      for (const bad of invalid) {
        let rejected = false;
        try {bus.configure(bad);} catch(e) {rejected = e instanceof RangeError;}
        assert(rejected && initial === JSON.stringify(bus.state),'invalid patch changed bus');
      }
      const sweep = (await render(cue,{constant:true,steps:[[128*20,{level:0}],[128*40,{level:1}],
        [128*60,{level:0}],[128*61,{level:1}],[128*80,{mode:'main'}]]}))[0];
      let largestStep = 0;
      for(let n=128*16;n<length;n++) largestStep = Math.max(largestStep,Math.abs(sweep[n]-sweep[n-1]));
      assert(largestStep<.003 && sweep[128*25]===0 && Math.abs(sweep[128*45]-.4)<1e-5,
             'abrupt or incomplete monitor ramp '+largestStep);
      const latency = {};
      for (const clock of [44100,48000,96000]) {
        const masterFrame = first(await render(null,{clock})), cueFrame = first(await render(cue,{clock}));
        assert(masterFrame === cueFrame && masterFrame >= impulse,'latency at '+clock);
        latency[clock] = {masterFrames:masterFrame-impulse,cueFrames:cueFrame-impulse};
      }
      return {sampleRate:sr,frames:length,maximumAbsoluteError:errors,limitedPeak:peak,
              largestRampStep:largestStep,invalidPatchesRejected:invalid.length,latency};
    }""")
assert not report['errors'] and not report['requests'], report
result = json.dumps(report, indent=2) + '\n'
(root / 'evidence').mkdir(exist_ok=True)
(root / 'evidence/conductor-cue-phones.json').write_text(result)
print(result)
