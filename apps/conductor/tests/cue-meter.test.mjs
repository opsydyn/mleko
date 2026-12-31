import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarbonMeter } from '../src/carbon-meter.mjs';

const level=x=>20*Math.log10(x);
const near=(actual,expected,tolerance=.01)=>{
  assert.ok(Math.abs(actual-expected)<=tolerance, `expected ${expected} ±${tolerance}, measured ${actual}`);
};
const silent=()=>0;
const sine=(rate,amplitude=.5,hz=1000)=>i=>amplitude*Math.sin(2*Math.PI*i*hz/rate);

// Drive the public API without a Web Audio runtime. This emulates overlapping
// AnalyserNode snapshots, including repeated reads of one render quantum.
async function fixture(t,rate=48000){
  const channels=[],tap={},output={},routes=new Set([output]);
  const source={
    connect(node){routes.add(node);},
    disconnect(node){assert.equal(node,tap);routes.delete(node);}
  };
  let frames=0;
  const context={
    sampleRate:rate,get currentTime(){return frames/rate;},
    createChannelSplitter(n){
      assert.equal(n,2);
      return Object.assign(tap,{connect(node,i){channels[i]=node;},disconnect(){}});
    },
    createAnalyser(){
      return {
        set fftSize(n){this.history=new Float32Array(n);},
        getFloatTimeDomainData(data){data.set(this.history);}
      };
    }
  };
  // The offline packer embeds only the function declaration.
  const factory=Function('return '+createCarbonMeter.toString())();
  const meter=factory(context,source);
  t.after(()=>{
    meter.dispose();meter.dispose();
    assert.deepEqual(routes,new Set([output]));
  });
  await meter.ready;
  assert.equal(meter.read().mode,'analyser');
  assert.deepEqual(routes,new Set([output,tap]));
  function feed(seconds,left=silent,right=left){
    const end=frames+Math.round(seconds*rate);
    while(frames<end){
      const n=Math.min(end-frames,1664);
      [left,right].forEach((signal,c)=>{
        const data=channels[c].history;
        data.copyWithin(0,n);
        for(let j=0;j<n;j++)data[data.length-n+j]=signal(frames+j);
      });
      frames+=n;
      meter.read();
    }
    return meter.read();
  }
  return {feed,meter};
}

for(const rate of [44100,48000,96000]){
  test(`K-weighting, sample peaks, RMS and correlation at ${rate} Hz`,async t=>{
    const {feed}=await fixture(t,rate);
    const silence=feed(.4);
    assert.deepEqual(silence,{mode:'analyser',peak:[-120,-120],rms:[-120,-120],
      truePeak:[-120,-120],hold:[-120,-120],correlation:0,momentary:-120,shortTerm:-120,clips:0});
    const x=feed(3,sine(rate));
    near(x.peak[0],level(.5));near(x.rms[1],level(.5/Math.SQRT2));
    near(x.truePeak[0],level(.5),.2);
    near(x.correlation,1);
    near(x.momentary,-6.02,.06);near(x.shortTerm,-6.02,.06);
    const opposite=feed(.4,sine(rate),sine(rate,-.25));
    near(opposite.correlation,-1);
    near(opposite.rms[1],level(.25/Math.SQRT2));
    near(opposite.momentary,-8.06,.06);
    const independent=feed(.4,sine(rate),sine(rate,.5,2000));
    near(independent.correlation,0);
    assert.equal(independent.clips,0);
  });
}

test('K-weighted response rolls off sub-bass and boosts the upper shelf',async t=>{
  const {feed}=await fixture(t);
  near(feed(1,sine(48000,.5,40)).momentary,-12.31,.1);
  near(feed(1,sine(48000,.5,10000)).momentary,-2.67,.1);
});

test('sample, RMS, M and S windows age independently while held peaks persist',async t=>{
  const {feed,meter}=await fixture(t);
  const signal=feed(3,sine(48000));
  const a=feed(.1);
  assert.equal(a.peak[0],-120);
  near(a.rms[0],signal.rms[0]+10*Math.log10(.75));
  near(a.momentary,signal.momentary+10*Math.log10(.75));
  const b=feed(.4);
  assert.equal(b.rms[0],-120);
  assert.equal(b.momentary,-120);
  near(b.shortTerm,signal.shortTerm+10*Math.log10(2.5/3));
  const c=feed(2.6);
  assert.equal(c.shortTerm,-120);
  assert.deepEqual(c.hold,signal.hold);
  meter.reset();
  assert.deepEqual(meter.read().hold,[-120,-120]);
});

test('4× FIR finds inter-sample overs across render blocks and resets only the hold/counter',async t=>{
  const {feed,meter}=await fixture(t);
  // 12 kHz sampled a quarter period apart, phase pi/4. Samples are below
  // full scale but the reconstructed sine has an amplitude of 0.8√2.
  const x=feed(.5,i=>i%4<2?.8:-.8,silent);
  near(x.peak[0],level(.8));
  near(x.truePeak[0],level(.8*Math.SQRT2),.25);
  assert.equal(x.truePeak[1],-120);
  assert.ok(x.clips>0);
  assert.deepEqual(meter.read(),x);
  assert.ok(x.hold[0]>=x.truePeak[0]);
  const z=feed(.2);
  assert.equal(z.truePeak[0],-120);
  assert.ok(z.hold[0]>=x.truePeak[0]);
  meter.reset();
  assert.deepEqual(meter.read(),{...z,hold:[-120,-120],clips:0});
  const clean=feed(.25);
  assert.deepEqual(clean.hold,[-120,-120]);
  assert.equal(clean.clips,0);
});

test('overs count once per channel excursion, including a sustained overload',async t=>{
  const {feed,meter}=await fixture(t);
  // Smooth edges avoid exciting multiple FIR ringing excursions.
  const pulse=i=>Math.max(0,Math.min(1.25,(i-1000)/100,(2000-i)/100));
  const burst=feed(.15,pulse,i=>pulse(i-100)+pulse(i-3500));
  assert.equal(burst.clips,3);
  near(burst.peak[1],level(1.25));
  meter.reset();
  assert.equal(feed(.2).clips,0);
});
