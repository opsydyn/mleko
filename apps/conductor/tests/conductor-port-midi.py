"""Use synthetic Web MIDI ports at the browser boundary. Exercise the packed player."""
from pathlib import Path
import hashlib
import json
import shutil
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = root / 'evidence'
out.mkdir(exist_ok=True)
html = (root / 'dist/Carbon-Port.html').read_bytes()
fixture = 'https://conductor.test/port'
report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), simulatedMidi=True,
              requests=[], errors=[], widths=[])
emulate = """
const controller=Object.assign(new EventTarget(),{id:'virtual-pad',name:'Virtual MIDI',state:'connected',
  opens:0,closes:0,async open(){this.opens++;return this},async close(){this.closes++;return this}});
const access=Object.assign(new EventTarget(),{inputs:new Map([[controller.id,controller]])});
window.permissionsRequested=[];
Object.defineProperty(navigator,'requestMIDIAccess',{value:async opts=>{
  permissionsRequested.push(opts);
  return access;
}});
window.sendMidi=bytes=>controller.dispatchEvent(Object.assign(new Event('midimessage'),
  {data:Uint8Array.from(bytes)}));
window.unplug=()=>{
  controller.state='disconnected';
  access.dispatchEvent(new Event('statechange'));
  return controller.closes;
};
"""
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1512, height=1190))
    page.route(fixture, lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
    page.add_init_script(emulate)
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:80])
            if r.url.startswith('http') and r.url != fixture else None)
    page.goto(fixture)
    page.set_default_timeout(12000)
    js, wait = page.evaluate, page.wait_for_function

    def button(key):
        page.click(f'[data-port-key="{key}"] button')

    def send(status, number, value):
        js('sendMidi', [status, number, value])

    def shot(name):
        page.mouse.move(2, 2)
        page.wait_for_timeout(130)
        page.screenshot(path=out / ('ConductorPort' + name + '.png'), full_page=name == 'Live')

    def leave():
        page.keyboard.press('Escape')
        wait('!portPanel.open')

    wait("""()=>window.mleko?.port && mleko.stage.last && !mleko.busy &&
        [0,1].every(i=>mleko.deck(i)?.separated) && mleko.take.read().storage""", timeout=60000)
    source = js('mleko.source')
    assert source == (root / 'Port.mleko').read_text()
    assert js('permissionsRequested') == []
    button('open')
    button('midi')
    wait('mleko.port.read().io.selected==="virtual-pad"')
    report['permissions'] = js('permissionsRequested')
    assert report['permissions'] == [dict(sysex=False)]
    assert js('mleko.plan.controls.length') == 35
    start = js('+mix.value')
    print('Initial balance', start)
    assert js('mleko.port.read().state.pickup')
    edge = 0 if start > 500 else 127
    send(176, 16, edge)
    assert js('mleko.port.read().last.status').startswith('Pickup')
    assert js('+mix.value') == start
    send(176, 16, round(start * 127 / 1000))
    send(176, 16, 90)
    wait('+mix.value===709')
    report['pickup'] = dict(initial=start, ignored=edge, final=js('+mix.value'))
    send(176, 18, 92)
    wait("mleko.port.read().overrides['ring.scatter']>0.72")
    button('release')
    wait("mleko.stage.last.params['ring.scatter']===0")
    send(176, 22, 127)
    send(176, 22, 64)
    wait("mleko.plan.stems[2].gain===0.504")
    report['bassGain'] = js('mleko.plan.stems[2].gain')
    print('Pickup, visual release and live bass control passed')
    leave()
    send(144, 46, 1)
    wait('[0,1].every(i=>mleko.transport.state(i).playing)')
    send(144, 46, 127)
    wait('mleko.stage.last.visual.beat>3 && mleko.performance.read().meter.momentary>-90')
    assert js('[0,1].every(i=>mleko.transport.state(i).playing)')
    shot('Live')
    button('open')
    button('bank3')
    button('pad7')
    assert js('portTarget.textContent') == 'ring.morph'
    before = js('mleko.source')
    launches = js('mleko.transport.stats.launches')
    button('learn')
    send(177, 74, 112)
    assert js('mleko.source') == before
    assert js('[portKind.value,portChannel.value,portNumber.value]') == ['cc', '2', '74']
    assert js('mleko.port.read().overrides') == {}
    button('assign')
    learned = 'control(ring.morph, by: cc(2, 74))'
    assert learned in js('mleko.source'), js('portMessage.textContent')
    assert js('mleko.transport.stats.launches') == launches and js('+mix.value') == 709
    report['liveAssignment'] = dict(launches=launches, fader=709, control=learned)
    send(177, 74, 112)
    wait("Math.abs(mleko.stage.last.params['ring.morph']-112/127)<1e-6")
    send(144, 46, 127)
    assert js('[0,1].every(i=>mleko.transport.state(i).playing)')
    send(128, 46, 52)
    send(144, 46, 8)
    wait('[0,1].every(i=>!mleko.transport.state(i).playing)')
    report['transport'] = js('mleko.transport.stats')
    assert report['transport']['misses'] == report['transport']['lateStarts'] == 0
    print('Playback and live assignment passed')
    page.fill('#portChannel', '1')
    page.fill('#portNumber', '16')
    button('assign')
    assert 'already controls mix.position' in js('portMessage.textContent')
    assert learned in js('mleko.source')
    page.select_option('#portKind', 'osc')
    page.fill('#portPath', '/port/live/morph')
    button('assign')
    assert 'control(ring.morph, by: osc("/port/live/morph"))' in js('mleko.source')
    button('clear')
    assert '/port/live/morph' not in js('mleko.source') and learned in js('mleko.source')
    report['protocolIsolation'] = True
    button('bypass')
    send(177, 74, 127)
    assert js('mleko.port.read().last.status') == 'Bypass'
    assert js('mleko.port.read().overrides') == {}
    button('bypass')
    send(177, 74, 86)
    wait("mleko.port.read().overrides['ring.morph']>0.67")
    assert js('unplug()') == 1
    assert js('mleko.port.read().overrides') == {}
    assert not js('mleko.port.read().io.selected')
    send(177, 74, 88)
    assert js('mleko.port.read().overrides') == {}
    report['hotUnplug'] = True
    leave()
    exact = js('mleko.source').replace('cc(2, 74)', 'cc(9, 75)') + '# Live controls\n'
    page.click('#edit')
    page.fill('#ce-code', exact)
    expect(page.locator('#ce-apply')).to_be_enabled()
    with page.expect_download() as dl:
        page.click('#ce-save')
    assert dl.value.path().read_bytes() == exact.encode()
    page.click('#ce-apply')
    wait('!studio.open')
    assert js('mleko.source') == exact
    assert js("mleko.take.act('save')")
    wait('mleko.take.read().slot')
    page.reload()
    wait('()=>window.mleko?.port && mleko.take.read().slot && !mleko.take.read().busy', timeout=60000)
    assert js("mleko.take.act('restore')")
    assert js('mleko.source') == exact
    assert not js('mleko.port.read().io.enabled') and js('permissionsRequested') == []
    button('open')
    button('bank3')
    button('pad7')
    assert js('[portKind.value,portChannel.value,portNumber.value]') == ['cc', '9', '75']
    report['exactScoreExport'] = report['sessionRestored'] = True
    print('Exact score export, visual editing, session recall and opt-in passed')
    button('midi')
    wait('mleko.port.read().io.selected==="virtual-pad"')
    button('bank1')
    button('pad11')
    send(176, 22, 64)
    send(176, 22, 100)
    wait('mleko.plan.stems[2].gain===0.787')
    for w in [1480, 1280, 1024, 940, 810, 781, 780, 650, 510, 430, 390, 360, 320]:
        page.set_viewport_size(dict(width=w, height=1000 if w > 500 else 1080))
        page.wait_for_timeout(60)
        layout = js("""()=>({width:innerWidth,over:portPanel.scrollWidth-portPanel.clientWidth,
          clipped:Array.from(portPanel.querySelectorAll('button'))
          .filter(b=>b.clientWidth>0 && b.scrollWidth>b.clientWidth+1).map(b=>b.innerText)})""")
        assert layout['over'] <= 1 and not layout['clipped'], layout
        report['widths'].append(layout)
        if w in [1480, 390]:
            shot('Hardware' if w == 1480 else 'Phone')
    assert not report['errors'] and not report['requests'], report
    print('Layouts', len(report['widths']))

    # Replace the score's input section using the user-facing source editor,
    # then drive all 46 destinations through a second channel of the same port.
    page.set_viewport_size(dict(width=1480, height=1000))
    button('pickup')
    assert not js('mleko.port.read().state.pickup')
    leave()
    targets = js('mleko.engine.carbon.controlTargets(mleko.plan)')
    assert len(targets) == 46
    controls = '\n'.join(f'    control({name}, by: cc(16, {i}))' for i, name in enumerate(targets))
    stripped = ''.join(line for line in source.splitlines(keepends=True)
                       if not line.strip().startswith('control('))
    mapped = stripped.replace('    # Launch', controls + '\n    # Launch')
    page.click('#edit')
    page.fill('#ce-code', mapped)
    expect(page.locator('#ce-apply')).to_be_enabled()
    page.click('#ce-apply')
    wait('!studio.open')
    assert js('mleko.source') == mapped
    checked = set()

    def move(name, value=127):
        send(191, targets.index(name), value)
        assert js('mleko.port.read().last.status') == name, name
        checked.add(name)

    def push(name):
        move(name)
        move(name, 0)

    move('mix.position', 32)
    wait('+mix.value===252')
    push('mix.auto')
    wait("document.getElementById('auto').getAttribute('aria-pressed')==='true'")
    move('mix.volume', 76)
    wait('Math.abs(mleko.transport.volume-.598)<.001')
    push('mix.mute')
    wait('mleko.transport.volume===0')
    push('mix.mute')
    wait('mleko.transport.volume>0')
    for playing in ['true', 'false']:
        push('mix.play')
        wait('[0,1].every(i=>mleko.transport.state(i).playing===' + playing + ')')
    for i, deck in enumerate(['dawn.', 'dusk.']):
        state = f'mleko.transport.state({i})'
        perf = f'mleko.performance.read().decks[{i}]'
        for on in ['true', 'false']:
            push(deck + 'pfl')
            wait(f'mleko.performance.read().phones.pfl[{i}]==={on}')
            push(deck + 'beatloop')
            wait(perf + '.loop===' + on)
        loop = js(state + '.loop')
        push(deck + 'loop')
        assert js(state + '.loop') != loop
        push(deck + 'loop')
        for n, part in enumerate(['vocals', 'drums', 'sub', 'harmony']):
            move(deck + part, 32)
            wait(f'mleko.plan.stems[{4*i+n}].gain===0.252')
        move(deck + 'speed', 127)
        wait(f'mleko.transport.state(mleko.transport.trimDeck({i})).speed===1.08')
        move(deck + 'speed', 64)
        wait(f'mleko.transport.state(mleko.transport.trimDeck({i})).speed===1')
        move(deck + 'pitch', 0)
        wait(state + '.tune===-6')
        move(deck + 'pitch', 64)
        wait(state + '.tune===0')
        push(deck + 'play')
        wait(state + '.playing')
        for pad in range(1, 4):
            push(deck + f'cue{pad}')
            wait(f'Math.abs({perf}.beat-{8*(pad-1)})<2')
        push(deck + 'cue4')
        wait(perf + '.pads[3]!==null')
        push(deck + 'cue')
        wait(state + '.time<1')
        push(deck + 'play')
        wait('!' + state + '.playing')
        print('Verified controls on', deck[:-1])
    page.keyboard.press('f')
    wait('mleko.stage.expanded')
    for name in targets[35:]:
        move(name, 89)
        wait("name=>Math.abs(mleko.stage.last.params[name]-89/127)<1e-6", arg=name)
    page.keyboard.press('f')
    wait('!mleko.stage.expanded')
    assert checked == set(targets)
    report['destinationsExercised'] = sorted(checked)
    assert not report['errors'] and not report['requests'], report
    print('MIDI destinations exercised', len(checked))
(out / 'conductor-port-midi.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
