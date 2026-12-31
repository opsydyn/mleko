"""Test the shipped output controls and real Web Audio monitor matrix.

Only device discovery and sink capabilities are simulated. No hardware
permissions are requested. The PCM probes use Chromium's offline renderer.
"""
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root / 'dist/Carbon-Port.html').read_bytes()
fixture = 'https://conductor.test/port-audio'
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), errors=[], requests=[],
              simulatedDevices=True, physicalHardware=False)

devices = """()=>{
  const io=window.mockOutput={scans:0,choices:0,microphones:0,changes:[],deny:false,
    active:'',capacity:2,channels:2,plugged:true};
  const media=new EventTarget();
  const quad={kind:'audiooutput',deviceId:'quad',label:'USB interface'};
  media.enumerateDevices=async()=>{
    io.scans++;
    return [{kind:'audiooutput',deviceId:'default',label:'System default'},
      {kind:'audioinput',deviceId:'private',label:'Hidden microphone'},
      {kind:'audiooutput',deviceId:'stereo',label:'Stereo speakers'},
      {kind:'audiooutput',deviceId:'busy',label:'Occupied device'},
      ...(io.plugged?[quad]:[])];
  };
  media.getUserMedia=async()=>{io.microphones++;throw Error('Unexpected microphone request');};
  media.selectAudioOutput=async()=>{
    io.choices++;
    if(!navigator.userActivation.isActive)throw Error('User activation lost');
    if(io.deny)throw new DOMException('Rejected','NotAllowedError');
    return quad;
  };
  Object.defineProperty(navigator,'mediaDevices',{value:media});
  window.AudioContext=class extends window.AudioContext {
    constructor(...args){
      super(...args);
      // The muted live browser has a stereo endpoint. Model a driver whose
      // channel negotiation depends on the sink, without playing audio.
      Object.defineProperties(this.destination,{
        maxChannelCount:{get:()=>io.capacity},
        channelCount:{get:()=>io.channels,set:n=>{
          if(n>io.capacity)throw new RangeError();
          io.channels=n;
        }}
      });
    }
    get sinkId(){return io.active;}
    async setSinkId(id){
      const phones=mleko.performance.read().phones;
      if(io.channels!==2||phones.mode!=='main'||phones.four)throw Error('Unsafe switch');
      io.changes.push(id);
      if(id==='busy')throw new DOMException('Busy','NotFoundError');
      io.capacity=id==='quad'?4:2;
      io.active=id;
      this.dispatchEvent(new Event('sinkchange'));
    }
  };
}"""

# Real PCM, with the main silent. Only the private deck carries a probe.
probe = """async()=>{
  const rows=[];
  for(const mode of ['four','cue','split']){
    const frames=128*80,sr=48000,at=128*20;
    const c=new OfflineAudioContext(4,frames,sr);
    const output=createCarbonOutput(c);
    const phones=createCarbonPhones(c,output);
    const source=c.createConstantSource();
    source.offset.value=.3;phones.connect(0,source);source.start(0);
    phones.configure({mode,pfl:[true,false]});
    const waits=[1,2,3].map(i=>c.suspend(i*at/sr));
    const rendered=c.startRendering();
    await waits[0];
    phones.outputChanged(true);
    await c.resume();await waits[1];
    phones.outputChanged();phones.configure({mode:'four'});
    await c.resume();await waits[2];
    phones.outputChanged();
    await c.resume();
    const buffer=await rendered;
    const all=[0,1,2,3];
    const peak=(first,last,channels)=>Math.max(...channels.map(i=>
      Math.max(...buffer.getChannelData(i).subarray(first,last).map(Math.abs))));
    rows.push({mode,frames,sampleRate:sr,privateBefore:peak(1024,at,all),
      duringSwitch:peak(at,2*at,all),rearmedPrivate:peak(2*at,3*at,[2,3]),
      leakedToMain:peak(2*at,3*at,[0,1]),afterReset:peak(3*at,frames,all)});
  }
  return rows;
}"""

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1512, height=1190),
                            reduced_motion='reduce')
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:80])
            if r.url.startswith('http') and r.url != fixture else None)
    page.route(fixture, lambda route: route.fulfill(body=html,content_type='text/html; charset=utf-8'))
    page.add_init_script('('+devices+')()')
    page.goto(fixture)
    js,wait = page.evaluate,page.wait_for_function
    wait('()=>window.mleko?.port && !mleko.busy && mleko.deck(1)?.separated',timeout=60000)
    page.set_default_timeout(10000)
    def key(name):
        return page.locator(f'[data-port-key="{name}"] button')
    def route(name):
        return page.locator(f'[data-cue="{name}"] button')
    def settled():
        wait('!mleko.port.read().audio.busy')
    def phones():
        return js('mleko.performance.read().phones')
    output=page.locator('#portOutput')
    key('open').click()
    expect(output).to_be_visible()
    assert js('mockOutput.scans===0 && mockOutput.choices===0 && mockOutput.changes.length===0')
    key('scan').click()
    settled()
    assert js('mockOutput.scans===1')
    assert js('Array.from(portOutput.options,o=>o.value)')==['','stereo','busy','quad']
    output.select_option('stereo')
    settled()
    expect(output).to_have_value('stereo')
    js('mockOutput.deny=true')
    key('choose').click()
    settled()
    expect(output).to_have_value('stereo')
    expect(page.locator('#portMessage')).to_contain_text('permission denied')
    js('mockOutput.deny=false')
    key('choose').click()
    settled()
    expect(output).to_have_value('quad')
    expect(page.locator('#portAudioInfo')).to_contain_text('4 ch')
    page.click('#portClose')
    expect(route('four')).to_be_enabled()
    page.click('#deck0 [data-cue=pfl] button')
    route('four').click()
    assert phones()['mode']=='four' and js('mockOutput.channels===4')
    key('open').click()
    output.select_option('busy')
    settled()
    expect(output).to_have_value('quad')
    expect(page.locator('#portMessage')).to_contain_text('not found')
    assert phones()['mode']=='main' and js('mockOutput.channels===2')
    page.click('#portClose')
    route('four').click()
    assert phones()['mode']=='four'
    key('open').click()
    js("""()=>{
        mockOutput.plugged=false;
        mockOutput.capacity=2;
        navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    }""")
    settled()
    expect(page.locator('#portAudioInfo')).to_contain_text('2 ch')
    expect(page.locator('#portMessage')).to_contain_text('unavailable')
    assert phones()['mode']=='main' and phones()['pfl']==[True,False]
    output.select_option('')
    settled()
    expect(output).to_have_value('')
    page.click('#portClose')
    expect(route('four')).to_be_disabled()
    report['devices']=js('mockOutput')
    assert report['devices']['changes']==['stereo','quad','busy','']
    assert report['devices']['microphones']==0 and report['devices']['choices']==2
    assert report['devices']['scans']==2
    # Use the exact same functions embedded in the packaged player, without
    # exporting additional test hooks in the production browser module.
    for name in ['carbon-transport.mjs','carbon-phones.mjs']:
        code=(root/'src'/name).read_text().split('export function ',1)[1]
        code='function '+code.split('\n}',1)[0]+'\n}'
        assert code.encode() in html,name
        page.add_script_tag(content=code)
    report['pcm']=js(probe)
    for row in report['pcm']:
        assert row['privateBefore']>.12 and row['rearmedPrivate']>.12,row
        assert row['duringSwitch']==row['leakedToMain']==row['afterReset']==0,row
    assert not report['errors'] and not report['requests'],report
    result=json.dumps(report,indent=2,allow_nan=False)+'\n'
    (root/'evidence').mkdir(exist_ok=True)
    (root/'evidence/conductor-port-audio.json').write_text(result)
    print(result)
