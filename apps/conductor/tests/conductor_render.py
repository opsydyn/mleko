"""Common offline clock and stereo checks for the packaged Conductor players."""

# Use one fresh frame per mode so there is no previous mix state, echo
# history or compressor gain reduction when either performance begins.
install = """seconds=>{
  const sr=48000;
  window.AudioContext=class extends OfflineAudioContext {
    constructor(){
      super(2,(seconds+1)*sr,sr);
      window.ctx=this;
    }
    // The player requests user-gesture resume on a suspended live device.
    get state(){return 'running';}
  };
  window.setInterval=()=>0;
  const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(at,...args){
    if(this.context===window.ctx)window.launch??=Math.round(at*sr);
    return start.call(this,at,...args);
  };
}"""

perform = """async ({adaptive,seconds,tag})=>{
  if(!adaptive)document.getElementById('sceneLock').click();
  const {plan,transport:t}=mleko;
  if(plan.conduct.enabled!==adaptive || !plan.counterpoint.enabled)
    throw Error('Wrong arrangement mode');
  if(!await t.play())throw Error('Could not start both decks');
  const sr=ctx.sampleRate, stride=sr/100, points=[], sections=[];
  const beats=[], mixes=[], trims=[];
  const grid=mleko.deck(plan.master).grid;
  const stops=Array.from({length:(seconds+1)*10-1},(_,i)=>ctx.suspend((i+1)/10));
  const rendering=ctx.startRendering();
  for(const stop of stops){
    await stop;
    t.pump();
    // Inspect each 100 Hz automation row while it is in the queue.
    while(points.length<seconds*100 &&
          (launch+points.length*stride)/sr < ctx.currentTime+.1){
      const sample=points.length*stride;
      const row=t.rowAt((launch+sample)/sr);
      const frame=mleko.snapshot(row);
      const beat=Math.max(0,grid.beatAt(plan.master?row.timeB:row.timeA));
      const gestures=frame.gestures;
      if(gestures && gestures.beat!==beat)throw Error('Gesture clock drift at '+sample);
      beats.push(beat);
      mixes.push(frame.mix);
      trims.push(gestures?.values['mix.volume']??1);
      if(row.reason!=='locked'||!row.playA||!row.playB||frame.mix!==(gestures?.values['mix.position']??.5))
        throw Error('Expected scored, locked pair at '+sample);
      const c=frame.stems.conductor;
      if(!frame.stems.scene||!!c!==adaptive)throw Error('Incorrect scene mode');
      points.push([row.timeA,row.timeB,row.harmony.shiftA,row.harmony.shiftB]);
      if(c && sections.at(-1)?.kind!==c.section)
        sections.push({start:sample,kind:c.section,focus:c.focus?'B':'A',beat:c.at});
    }
    await ctx.resume();
  }
  const buffer=await rendering;
  if(t.stats.misses || points.length!==seconds*100)throw Error('Incomplete render');
  // Retain float samples in memory for comparison, never encode or export audio.
  parent[tag]={buffer,points,launch,sections,beats,mixes,trims};
  return {launch,volume:t.volume,stats:t.stats};
}"""


def render(page, player, score, seconds, tag, *, adaptive=True, edit=None):
    """Start a clean player and optionally apply a score through its editor."""
    page.evaluate("document.body.appendChild(document.createElement('iframe')); void 0")
    frame = page.main_frame.child_frames[-1]
    frame.evaluate(install, seconds)
    frame.set_content(player.decode())
    frame.wait_for_function(
        '()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated',
        timeout=60000)
    assert frame.evaluate('mleko.source') == score
    if edit is not None:
        frame.evaluate("""source=>{
          document.getElementById('edit').click();
          const field=document.getElementById('ce-code');
          field.value=source;
          field.dispatchEvent(new Event('input'));
          const apply=document.getElementById('ce-apply');
          if(apply.disabled)throw Error(document.getElementById('ce-message').textContent);
          apply.click();
        }""", edit)
        frame.wait_for_function("!document.getElementById('studio').open && !mleko.busy")
        assert frame.evaluate('mleko.source') == edit
    return frame.evaluate(perform, dict(adaptive=adaptive, seconds=seconds, tag=tag))


def latency_frames(page):
    return page.evaluate("""async ()=>{
      const sr=48000;
      // Measure Chromium's compressor lookahead separately. Do not include
      // scheduling lead or processor latency in the quiet-run measurement.
      const probe=new OfflineAudioContext(2,sr/10,sr), pulse=probe.createBufferSource();
      pulse.buffer=probe.createBuffer(2,sr/10,sr);
      pulse.buffer.getChannelData(0)[512]=.2;
      pulse.connect(probe.createDynamicsCompressor()).connect(probe.destination);
      pulse.start();
      const latency=(await probe.startRendering()).getChannelData(0).findIndex(v=>v>.001)-512;
      return latency;
    }""")


def parity_check(page, first, second):
    return page.evaluate("""([first,second])=>{
      const a=window[first],b=window[second];
      if(a.launch!==b.launch || JSON.stringify(a.points)!==JSON.stringify(b.points))
        throw Error('Position or pitch differed from reference');
      let worst=0,changed=0,compared=0;
      for(let ch=0;ch<2;ch++){
        const left=a.buffer.getChannelData(ch),right=b.buffer.getChannelData(ch);
        if(left.length!==right.length)throw Error('Different lengths');
        for(let j=0;j<left.length;j++){
          const delta=Math.abs(left[j]-right[j]);
          if(!Number.isFinite(delta))throw Error('Nonfinite stereo output');
          if(delta>0)changed++;
          if(delta>worst)worst=delta;
          compared++;
        }
      }
      return {compared,changed,peakSampleError:worst,matchedClockRows:a.points.length};
    }""",[first,second])
