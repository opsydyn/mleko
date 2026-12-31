"""Drive the offline History controls. Only disposable copies receive test decisions."""
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
dist = Path(os.environ.get('ACID_PAL_DIST', root/'player/dist')).resolve()
cli = os.environ.get('ACID_PAL_BIN', root/'target/release/acid-pal')
url = 'https://localhost/ACID-PAL-Chain.html'
errors = []


def local(route):
    if route.request.url == url:
        route.fulfill(path=dist/'ACID-PAL-Chain.html', content_type='text/html')
    elif route.request.url.startswith('blob:'):
        route.continue_()
    else:
        errors.append(route.request.url)
        route.abort()


def studio_page():
    fresh = browser.new_page(viewport={'width': 1180, 'height': 1020}, accept_downloads=True)
    fresh.set_default_timeout(12000)
    fresh.route('**/*', local)
    fresh.on('pageerror', lambda e: errors.append(str(e)))
    fresh.goto(url)
    fresh.locator('.key.edit button').click(timeout=45000)
    return fresh


def button(key):
    return page.locator('.key.' + key + ' button')


def tap(key):
    button(key).click()


def save(key, name):
    with page.expect_download() as job:
        tap(key)
    assert not job.value.suggested_filename.endswith('-history.history.json')
    job.value.save_as(tmp/name)
    return tmp/name


def load(key, path):
    with page.expect_file_chooser() as picker:
        tap(key)
    picker.value.set_files(path)


def reload():
    expect(label).to_have_text('AUTO SAVED', timeout=20000)
    page.reload()
    page.locator('.key.edit button').click(timeout=45000)
    expect(button('recover')).to_be_enabled(timeout=40000)
    tap('recover')


def hear():
    tap('reviewPlay')
    expect(button('sideB')).to_be_enabled(timeout=90000)
    expect(button('saveHistory')).to_be_disabled()
    page.wait_for_timeout(450)
    tap('sideB')
    page.wait_for_timeout(450)
    tap('stop')
    expect(button('closePlan')).to_be_enabled()


def receipt(path, name):
    def run(*cmd):
        return subprocess.check_output([cli, 'history', tmp/name, *cmd])
    info = json.loads(run('import', path))
    run('export', tmp/(name+'.out'), '--bundle')
    assert path.read_bytes() == (tmp/(name+'.out')).read_bytes()
    return info


def check_buffer(base):
    expect(button('buffer')).to_be_disabled()
    load('open', base)
    expect(button('buffer')).to_be_enabled(timeout=20000)
    original = save('save', 'before.take.json').read_bytes()
    # Cancel while the worker is preparing, then start a new pass immediately.
    tap('buffer')
    page.keyboard.press('Escape')
    expect(button('buffer')).to_be_enabled(timeout=20000)
    expect(button('timing')).to_be_disabled()
    for width in (390, 740, 1180):
        page.set_viewport_size({'width': width, 'height': 1020})
        expect(button('buffer')).to_be_visible()
        assert page.locator('.playback').evaluate(
            'e => e.scrollWidth <= e.clientWidth + 1'), width
    tap('buffer')
    expect(page.locator('.output .state')).to_have_text('BUFFER', timeout=60000)
    for key in ('replay', 'record', 'punch', 'listen', 'buffer'):
        expect(button(key)).to_be_disabled()
    expect(button('buffer')).to_be_enabled(timeout=380000)
    report = json.loads(save('timing', 'ended.json').read_bytes())
    assert len(report['passes']) == 1, report
    row = report['passes'][0]
    assert row['mode'] == 'buffer' and row['preparation_ms'] > 0
    assert row['context_frames'] >= row['rendered_frames'] - 512, row
    assert original == save('save', 'after.take.json').read_bytes()
    assert not errors, errors
    print('Buffered take cancelled, restarted and completed with unchanged take bytes.', row['rendered_frames'])


def compare_conductor_timing(base):
    load('open', base)
    expect(screen).to_contain_text('Ghost')
    for guided in (False, True, True, False):
        tap('play')
        expect(button('conduct')).to_be_enabled(timeout=40000)
        if guided:
            tap('conduct')
            expect(button('conduct')).to_have_text('GUIDING')
        tap('reply0')
        expect(page.locator('.answerDeck')).to_contain_text('ANSWER · Ghost', timeout=20000)
        page.wait_for_timeout(14500)
        tap('stop')
        expect(button('play')).to_be_enabled(timeout=20000)
    report = json.loads(save('timing', 'comparison.json').read_bytes())
    assert len(report['passes']) == 4 and not errors
    for row, guided in zip(report['passes'], (False, True, True, False)):
        row['conductor'] = guided
        print(guided, row['min_block_frames'], row['max_block_frames'], row['underruns_during_pass'])
    (dist/'conductor-timing.json').write_text(json.dumps(report, indent=2))


def compare_midi_timing():
    # Identical eight-bar windows with the UI held at one size. Both use
    # Live Evolve. Keys exercises the same time mapping and worklet as MIDI.
    direct = bool(os.environ.get('ACID_PAL_RECALL') or os.environ.get('ACID_PAL_ROOM')
                  or os.environ.get('ACID_PAL_DUET')
                  or os.environ.get('ACID_PAL_DIRECT_CHECK') == '1'
                  or not os.environ.get('ACID_PAL_MIDI_DEMO'))
    space = direct and os.environ.get('ACID_PAL_SPACE') == '1'
    memory = direct and os.environ.get('ACID_PAL_MEMORY') == '1'
    route = 'space' if space else 'direct' if direct else 'exchange'
    if memory:
        route += '-memory'
    small = os.environ.get('ACID_PAL_SMALL') == '1'
    eco = os.environ.get('ACID_PAL_ECO') == '1'
    if eco:
        tap('eco')
    if small:
        tap('small')
    modes = [False, True, True, False]
    signal = page.locator('.railTitle.second .signal')
    for armed in modes:
        tap('play')
        expect(button('liveEvolve')).to_be_enabled(timeout=40000)
        tap('liveEvolve')
        expect(button('midiKeys')).to_be_enabled()
        if not direct:
            tap('midiExchange')
        if armed:
            if space and button('midiSpace').get_attribute('aria-pressed') != 'true':
                tap('midiSpace')
            if memory and button('midiMemory').get_attribute('aria-pressed') != 'true':
                tap('midiMemory')
            tap('midiKeys')
            if memory:
                expect(page.locator('.memoryRecall')).to_have_text('LISTENING')
            if space:
                expect(page.locator('.spaceReadout')).to_have_text('SPACE')
            expect(page.locator('.midiStatus')).to_contain_text('LISTEN')
            expect(page.locator('.midiNote')).to_have_count(int(direct))
        for bar in (2, 5):
            expect(signal).to_contain_text(f'BAR {bar:02} /', timeout=16000)
            if armed:
                if space:
                    page.keyboard.down('a')
                    page.wait_for_timeout(270)
                    page.keyboard.down('f')
                    page.keyboard.up('a')
                else:
                    page.keyboard.press('Shift+a', delay=65)
                    page.wait_for_timeout(210)
                    page.keyboard.press('f', delay=75)
                expect(page.locator('.midiStatus')).to_contain_text('ASTRA REPLY', timeout=11000)
                answer = bar + (1 if direct else 2)
                expect(signal).to_contain_text(f'BAR {answer:02} /')
                if space:
                    expect(page.locator('.spaceReadout')).to_contain_text('freed')
                    page.keyboard.up('f')
        expect(signal).to_contain_text('BAR 09 /', timeout=16000)
        tap('stop')
        expect(button('play')).to_be_enabled(timeout=15000)
    report = json.loads(save('timing','passes.json').read_bytes())
    assert len(report['passes']) == len(modes) and not errors
    for armed, row in zip(modes, report['passes']):
        row['keys'] = armed
        row['route'] = route
        print('Keys', armed, 'blocks', row['blocks'], 'frames', row['min_block_frames'],
              row['max_block_frames'], 'XR', row['underruns_during_pass'])
    suffix = ('-256' if small else '') + ('-eco' if eco else '')
    (dist/f'{route}{suffix}-timing.json').write_text(json.dumps(report, indent=2)+'\n')


def simulate_midi_devices():
    # Local EventTargets deliberately replace device discovery for this test.
    page.evaluate("""() => {
        const port = name => Object.assign(new EventTarget(), {
            name, state: 'connected', started: 0, closed: 0,
            async open() { this.started++ }, async close() { this.closed++ },
        })
        const a = port('Other'), b = port('Test controller')
        const access = Object.assign(new EventTarget(), { inputs: new Map([['a',a],['b',b]]) })
        window.testMidi = { a, b, access, requests: [], send(input,...data) {
            input.dispatchEvent(Object.assign(new Event('midimessage'), { data: Uint8Array.from(data) }))
        } }
        Object.defineProperty(navigator, 'requestMIDIAccess', { value: async opts => {
            testMidi.requests.push(opts)
            return access
        } })
    }""")


def unplug_test_controller():
    page.evaluate("""() => {
        testMidi.b.state = 'disconnected'
        testMidi.access.dispatchEvent(new Event('statechange'))
        testMidi.send(testMidi.b, 144, 80, 90)
    }""")
    expect(page.locator('.midiDeck')).to_contain_text('MIDI disconnected')
    assert page.evaluate('testMidi.b.closed') == 1


def check_midi_exchange():
    direct = os.environ.get('ACID_PAL_DIRECT_CHECK') == '1'
    simulate_midi_devices()
    if os.environ.get('ACID_PAL_DEVELOP'):
        expect(page.locator('.track strong')).to_contain_text('Second Nature')
    elif os.environ.get('ACID_PAL_RECALL'):
        expect(page.locator('.track strong')).to_contain_text('Long Memory')
    elif os.environ.get('ACID_PAL_ROOM'):
        expect(page.locator('.track strong')).to_contain_text('Room to Play')
    elif os.environ.get('ACID_PAL_DUET'):
        expect(page.locator('.track strong')).to_contain_text('Direct Duet')
    elif os.environ.get('ACID_PAL_MIDI_DEMO'):
        expect(page.locator('.track strong')).to_contain_text('MIDI Exchange')
    tap('record')
    expect(button('liveEvolve')).to_be_enabled(timeout=40000)
    tap('liveEvolve')
    deck = page.locator('.midiDeck')
    detail = deck.locator('.midiStatus')
    badge = deck.locator('.midiNote')
    expect(deck).to_be_visible()
    expect(detail).to_contain_text('Play live over Astra')
    if not direct:
        tap('midiExchange')
        expect(detail).to_contain_text('Your call plays next bar')
    assert not page.evaluate('testMidi.requests.length')
    tap('midiInput')
    expect(deck).to_contain_text('1/2')
    tap('midiNext')
    expect(deck).to_contain_text('2/2')
    tap('midiArm')
    expect(detail).to_contain_text('LISTEN')
    expect(button('midiExchange')).to_be_disabled()
    expect(button('midiDirect')).to_be_disabled()
    expect(badge).to_have_count(int(direct))
    assert page.evaluate('testMidi.requests') == [{'sysex': False}]
    assert page.evaluate('[testMidi.a.started,testMidi.b.started]') == [0,1]
    for width in [390, 780, 1180]:
        page.set_viewport_size({'width': width, 'height': 1020})
        assert deck.evaluate('el => el.scrollWidth <= el.clientWidth')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    signal = page.locator('.railTitle.second .signal')

    def next_bar():
        current = signal.inner_text()
        expect(signal).not_to_have_text(current,timeout=12000)
        return int(signal.inner_text().split()[1])

    captured = next_bar()
    page.evaluate("""() => {
        testMidi.send(testMidi.a, 144, 81, 90)
        testMidi.send(testMidi.b, 176, 74, 103)
        testMidi.send(testMidi.b, 145, 55, 120)
    }""")
    if direct:
        expect(badge).to_have_text('YOU · G3')
    page.wait_for_timeout(250)
    page.evaluate("""direct => {
        testMidi.send(testMidi.b, 145, 51, 81)
        testMidi.send(testMidi.b, 129, 55, 0)
        if (!direct) testMidi.send(testMidi.b, 145, 51, 0)
    }""", direct)
    if direct:
        # Hold the second note into Astra's reply. Releasing the earlier
        # note must leave the newer key sounding.
        expect(badge).to_have_text('YOU · D♯3')
    expect(detail).to_contain_text('2 notes in')
    role = 'ASTRA REPLY' if direct else 'YOUR CALL'
    expect(detail).to_contain_text(role, timeout=12000)
    expect(signal).to_contain_text(f'BAR {captured+1:02} /')
    expect(detail).to_contain_text('1 bar learned')
    expect(detail).to_contain_text('Accent 50%')
    if direct:
        expect(detail).to_contain_text('Legato 100%')
        expect(badge).to_have_text('YOU · D♯3')
        page.screenshot(path=dist/'direct-duet.png', full_page=True)
        page.evaluate('testMidi.send(testMidi.b, 145, 51, 0)')
        expect(badge).to_have_text('YOU · —')
    else:
        expect(detail).to_contain_text('Legato 50%')
        expect(detail).to_contain_text('ASTRA REPLY', timeout=12000)
        page.screenshot(path=dist/'midi-exchange.png', full_page=True)
    tap('midiReset')
    expect(detail).to_contain_text('Play live over Astra' if direct else 'Your call plays next bar')
    unplug_test_controller()
    tap('midiKeys')
    expect(detail).to_contain_text('LISTEN')
    keyboard = next_bar()
    if direct:
        page.keyboard.down('Shift')
        page.keyboard.down('a')
        page.keyboard.up('Shift')
        expect(badge).to_have_text('YOU · C2')
    else:
        page.keyboard.press('Shift+a', delay=100)
    expect(detail).to_contain_text('1 note in')
    expect(detail).to_contain_text(role, timeout=12000)
    expect(signal).to_contain_text(f'BAR {keyboard+1:02} /')
    expect(detail).to_contain_text('Accent 100%')
    tap('midiOff')
    if direct:
        page.keyboard.up('a')
        expect(badge).to_have_count(0)
    expect(button('midiExchange')).to_be_enabled()
    expect(button('midiOff')).to_be_disabled()
    tap('clearReplies')
    expect(deck).to_have_count(0)
    tap('stop')
    expect(button('replay')).to_be_enabled(timeout=20000)
    report = json.loads(save('timing','midi-timing.json').read_bytes())
    assert len(report['passes']) == 1 and report['passes'][0]['mode'] == 'record'
    (dist/'midi-timing.json').write_text(json.dumps(report, indent=2)+'\n')
    raw = save('save','calls.take.json').read_bytes()
    take = json.loads(raw)
    score = take['score']

    def attacks(number):
        index = score['performance'][number-1]['pattern'] - 1
        return [s['note'] for s in score['patterns'][index]['steps'] if isinstance(s,dict)]

    first = attacks(captured+1)
    if direct:
        # The score contains Astra's replies, the monitor contains precisely
        # what reached the second voice (including Off with a held key).
        for row, call in [(first, [55, 51]), (attacks(keyboard+1), [36])]:
            pitches = [n['pitch'] for n in row]
            assert len(pitches) > len(call) and {p % 12 for p in pitches} == {p % 12 for p in call}, pitches
        events = take['monitor']
        frames = [e['frame'] for e in events]
        assert frames == sorted(frames) and frames[0] < frames[1] < frames[3] < frames[-2] < frames[-1], events
        packets = [(e['status'], e['pitch'], e['velocity']) for e in events]
        assert [p for p in packets if p[0]] == [
            (145, 55, 120), (145, 51, 81), (129, 55, 0), (145, 51, 0), (144, 36, 116)
        ], packets
        assert packets[-1] == (0, 0, 0), packets
    else:
        assert 'monitor' not in take
        assert [n['pitch'] for n in first] == [55,51], first
        assert first[0]['accent'] and first[0]['slide']
        answer = attacks(captured+2)
        assert answer and answer != first
        assert [n['pitch'] for n in attacks(keyboard+1)] == [36]
    assert b'Test controller' not in raw
    assert not errors, errors
    print('Direct' if direct else 'Exchange',
          'simulated MIDI input, learned reply, disconnect, laptop keys and exact recorded notes verified.')


def check_motif_memory(develop=False):
    simulate_midi_devices()
    source = save('score', 'before-memory.json').read_bytes()
    score = json.loads(source)
    if demo := os.environ.get('ACID_PAL_DEVELOP') or os.environ.get('ACID_PAL_RECALL'):
        title = 'Second Nature' if os.environ.get('ACID_PAL_DEVELOP') else 'Long Memory'
        expect(page.locator('.track strong')).to_contain_text(title)
        assert score == json.loads((Path(demo)/'Starter.json').read_bytes())

    # Use the audible clock for the keyboard player's entrances. Waiting on
    # the visual bar labels would add up to several sixteenths of display lag.
    page.evaluate("""() => {
        const connect = AudioWorkletNode.prototype.connect
        AudioWorkletNode.prototype.connect = function(...args) {
            const result = connect.apply(this, args)
            const clock = this.context, start = clock.currentTime
            window.elapsed = () => clock.getOutputTimestamp().contextTime - start
            window.keyTrace = []
            window.addEventListener('keydown', event => {
                if (!event.code.startsWith('Key')) return
                const out = clock.getOutputTimestamp()
                const t = out.contextTime - start + (event.timeStamp - out.performanceTime) / 1000
                window.keyTrace.push([event.code, Math.round(t * clock.sampleRate)])
            }, true)
            return result
        }
    }""")
    tap('record')
    expect(button('liveEvolve')).to_be_enabled(timeout=40000)
    tap('liveEvolve')
    deck = page.locator('.midiDeck')
    memory = deck.locator('.memoryReadout')
    status = deck.locator('.midiStatus')
    signal = page.locator('.railTitle.second .signal')
    expect(button('midiMemory')).to_have_attribute('aria-pressed', 'false')
    expect(button('midiDevelop')).to_be_disabled()
    expect(memory).to_have_count(0)
    tap('midiExchange')
    expect(button('midiMemory')).to_be_disabled()
    tap('midiDirect')
    tap('midiSpace')
    button('midiMemory').press('Space')
    expect(memory).to_contain_text('Repeat a figure')
    expect(button('midiDevelop')).to_have_attribute('aria-pressed', 'false')
    if develop:
        button('midiDevelop').press('Space')
        expect(button('midiDevelop')).to_have_attribute('aria-pressed', 'true')
    tap('midiKeys')
    expect(button('midiMemory')).to_be_disabled()
    expect(button('midiDevelop')).to_be_disabled()
    expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 0')
    assert not page.evaluate('testMidi.requests.length')

    # Two statements on the same unswung cells. Transpose the second down
    # two semitones and move its accent so the eventual source is unambiguous.
    for bar, notes in [(3, ('Shift+s', 'g', 'f')), (5, ('a', 'Shift+f', 'd'))]:
        for tick, key in zip((2, 6, 10), notes):
            target = ((bar - 1) * 16 + tick) * 15 / score['bpm']
            page.wait_for_function('at => elapsed() >= at', arg=target, polling=4)
            page.keyboard.press(key, delay=55)
        print('Keyboard input frames relative to connection', page.evaluate('keyTrace'), flush=True)
        expect(status).to_contain_text('3 notes in')
        expect(signal).to_contain_text(f'BAR {bar+1:02} /')
        expect(status).to_contain_text('ASTRA REPLY')
        if bar == 3:
            expect(memory.locator('.memorySource')).to_have_count(0)
    expect(memory.locator('.memorySource')).to_have_text('MOTIF · BAR 03')
    expect(memory.locator('.memoryVotes')).to_have_text('HEARD ×2')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 0')
    for width in (390, 780, 940, 1180):
        page.set_viewport_size({'width': width, 'height': 1020})
        assert deck.evaluate('e => e.scrollWidth <= e.clientWidth + 1'), width
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    expect(memory.locator('.memoryRecall')).to_have_text('RECALL · BAR 03', timeout=45000)
    recalled = int(signal.inner_text().split()[1])
    assert recalled >= 9 and (recalled - 1) % 4 == 0, recalled
    expect(status).to_contain_text('ASTRA RECALL')
    expect(memory.locator('.memoryVotes')).to_have_text('HEARD ×2')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 1')
    if develop:
        return check_developed_return(source, recalled)
    expect(memory.locator('.memoryKind')).to_have_count(0)
    page.screenshot(path=dist/'long-memory.png', full_page=True)
    expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 1')

    # Forget releases held keys without disarming either option. Unplug
    # while playing the other input, then try a stale packet from that port.
    page.keyboard.down('k')
    expect(deck.locator('.midiNote')).to_have_text('YOU · C3')
    tap('midiReset')
    page.keyboard.up('k')
    expect(deck.locator('.midiNote')).to_have_text('YOU · —')
    expect(deck.locator('.spaceReadout')).to_have_text('SPACE')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 0')
    expect(memory.locator('.memorySource')).to_have_count(0)
    tap('midiOff')
    tap('midiSpace')
    tap('midiInput')
    tap('midiNext')
    tap('midiArm')
    expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
    expect(deck.locator('.spaceReadout')).to_have_count(0)
    page.evaluate('testMidi.send(testMidi.b, 145, 45, 116)')
    expect(deck.locator('.midiNote')).to_have_text('YOU · A2')
    unplug_test_controller()
    expect(memory.locator('.memoryRecall')).to_have_count(0)
    expect(button('midiMemory')).to_be_enabled()
    tap('clearReplies')
    expect(deck).to_have_count(0)
    tap('stop')
    expect(button('save')).to_be_enabled(timeout=20000)
    raw = save('save', 'memory.take.json').read_bytes()
    take = json.loads(raw)
    played = take['score']
    pattern = played['performance'][recalled - 1]['pattern']
    row = played['patterns'][pattern - 1]['steps']
    assert [(i, s['note']['pitch'], s['note']['accent']) for i, s in enumerate(row) if isinstance(s, dict)] == [
        (2, 38, True), (6, 43, False), (10, 41, False)
    ], row
    events = take['monitor']
    assert [e['pitch'] for e in events if e['status'] >> 4 == 9] == [38, 43, 41, 36, 41, 39, 48, 45], events
    assert [e['status'] for e in events[-4:]] == [144, 0, 145, 0]
    assert b'Test controller' not in raw and b'"motif"' not in raw
    assert source == save('score', 'after-memory.json').read_bytes()
    report = json.loads(save('timing', 'memory-recording.json').read_bytes())
    (dist/'memory-recording.json').write_text(json.dumps(report, indent=2)+'\n')
    assert not errors, errors
    print('Memory recognized the transposition and returned bar 3 in bar', recalled,
          'with the original accent. Forget, unplug, recorded notes and unchanged score verified.')


def check_developed_return(source, first):
    assert first == 9, first
    memory = page.locator('.memoryReadout')
    signal = page.locator('.railTitle.second .signal')
    queue = page.locator('.momentQueue')
    expect(memory.locator('.memoryKind')).to_have_text('LITERAL')
    expect(memory.locator('.memoryVariations')).to_have_text('VARIATIONS · 0')
    expect(button('momentSave')).to_be_disabled()
    tap('momentMark')
    expect(queue).to_have_text('QUEUED · 01')
    expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
    # The next safe phrase entrance follows the breakdown. Preserve the
    # first queued marker in the screenshot of the changed return.
    expect(memory.locator('.memoryKind')).to_have_text('ECHO', timeout=65000)
    second = int(signal.inner_text().split()[1])
    assert second >= first + 8 and (second - 1) % 4 == 0, second
    expect(memory.locator('.memoryRecall')).to_have_text('RECALL · BAR 03')
    expect(memory.locator('.memoryVotes')).to_have_text('HEARD ×2')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 2')
    expect(memory.locator('.memoryVariations')).to_have_text('VARIATIONS · 1')
    expect(queue).to_have_text('QUEUED · 01')
    page.screenshot(path=dist/'second-nature.png', full_page=True)
    tap('momentMark')
    expect(queue).to_have_text('QUEUED · 02')
    expect(signal).to_contain_text(f'BAR {second+1:02} /')
    tap('stop')
    expect(button('save')).to_be_enabled(timeout=20000)
    raw = save('save', 'develop.take.json').read_bytes()
    take = json.loads(raw)
    score = take['score']

    def steps(bar):
        pattern = score['performance'][bar-1]['pattern']
        return score['patterns'][pattern-1]['steps']

    literal = steps(first)
    assert [(i, s['note']['pitch'], s['note']['accent']) for i, s in enumerate(literal) if isinstance(s, dict)] == [
        (2, 38, True), (6, 43, False), (10, 41, False)
    ], literal
    echo = steps(second)
    changed = [i for i in range(16) if echo[i] != literal[i]]
    assert len(changed) == 1 and literal[changed[0]] == 'rest', (literal, echo)
    pickup = echo[changed[0]]['note']
    assert (changed[0], pickup['pitch'], pickup['gate'], pickup['accent'], pickup['slide']) in [
        (12, 41, 7, False, False), (13, 41, 2, True, False),
        (12, 53, 10, False, False), (11, 41, 4, True, False),
    ], pickup
    assert [e['pitch'] for e in take['monitor'] if e['status'] >> 4 == 9] == [38, 43, 41, 36, 41, 39]
    assert save('score', 'after-develop.json').read_bytes() == source
    report = json.loads(save('timing', 'develop-recording.json').read_bytes())
    (dist/'develop-recording.json').write_text(json.dumps(report, indent=2)+'\n')
    print('Literal in bar', first, 'and Echo in bar', second, 'with one new note at step', changed[0]+1, flush=True)
    check_moment_history(first, second, raw, capture=True)


def check_borrowed_pick(picks):
    # A new song can borrow the figure without changing its own journal.
    expect(page.locator('.track strong')).to_contain_text('Afterimage')
    tap('history')
    before = save('saveHistory', 'before-borrow.history.json').read_bytes()
    load('momentImport', picks/'B.history.json')
    expect(button('momentImport')).to_have_text('DROP PICK')
    expect(page.locator('.savedMemory')).to_contain_text('FILE · V3 · BAR 41')
    expect(page.locator('.momentCount')).to_have_text('MOMENTS · 00')
    expect(button('momentRecall')).to_have_attribute('aria-pressed', 'false')
    expect(button('momentPreferA')).to_be_disabled()
    expect(button('momentPreferB')).to_be_disabled()
    assert save('saveHistory', 'after-borrow.history.json').read_bytes() == before
    tap('momentRecall')
    tap('momentImport')
    expect(button('momentImport')).to_have_text('LOAD PICK')
    expect(button('momentRecall')).to_have_count(0)
    load('momentImport', picks/'A.history.json')
    expect(page.locator('.savedMemory')).to_contain_text('FILE · V2 · BAR 41')
    tap('momentRecall')
    tap('history')
    tap('record')
    expect(button('liveEvolve')).to_be_enabled(timeout=40000)
    tap('liveEvolve')
    tap('midiDirect')
    tap('midiMemory')
    tap('midiDevelop')
    tap('midiKeys')
    memory = page.locator('.memoryReadout')
    expect(memory.locator('.memorySource')).to_have_text('SAVED · BAR 41')
    expect(memory.locator('.memoryRecall')).to_have_text('RECALL · BAR 41', timeout=55000)
    expect(page.locator('.railTitle.second .signal')).to_contain_text('BAR 09 /')
    page.screenshot(path=dist/'borrowed.png', full_page=True)
    expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
    tap('stop')
    expect(button('save')).to_be_enabled(timeout=25000)
    expect(button('momentRecall')).to_have_attribute('aria-pressed', 'false')
    doc = json.loads(save('save', 'borrowed.take.json').read_bytes())
    score = doc['score']
    played = score['performance'][8]['pattern']
    cues = json.loads((Path(os.environ['ACID_PAL_AFTERIMAGE'])/'Afterimage-A.cues.json').read_bytes())
    assert score['patterns'][played-1]['steps'] == cues['remembered']
    assert not doc.get('monitor')
    assert len(score['performance']) == 60
    report = json.loads(save('timing', 'borrowed-recording.json').read_bytes())
    (dist/'borrowed-recording.json').write_text(json.dumps(report, indent=2)+'\n')
    assert not errors, errors
    print('Borrowed B, dropped it, loaded A and recorded A in bar 9 of Afterimage. Song and journal stayed separate.')


def check_repertoire(folder, lead_only=False):
    path = folder/'Repertoire.history.json'
    # All five favourites in this fixture refer to the same original take.
    source = json.loads(path.read_bytes())['changes'][0]['request']['action']
    original = json.loads(json.loads(source['document'])['take'])['score']

    def steps(score, bar):
        pattern = score['performance'][bar-1]['pattern']
        return score['patterns'][pattern-1]['steps']

    expect(page.locator('.track strong')).to_contain_text('Countercurrent')
    backing = save('score', 'before-repertoire.json').read_bytes()
    tap('history')
    before = save('saveHistory', 'before-repertoire.history.json').read_bytes()
    load('momentImport', path)
    expect(button('momentImport')).to_have_text('DROP PICK')
    expect(page.locator('.momentCount')).to_have_text('MOMENTS · 00')
    labels = ['1 · V6 · BAR 09', '2 · V4 · BAR 49', '3 · V3 · BAR 21', '4 · V2 · BAR 34']
    expect(page.locator('.repertoireSlot')).to_have_text(labels)
    expect(button('momentRecall')).to_have_attribute('aria-pressed', 'false')
    expect(button('momentSet')).to_have_text('REPERTOIRE · 4')
    tap('momentSet')
    expect(button('momentSet')).to_have_text('LEAD ONLY')
    expect(button('momentSet')).to_have_attribute('aria-pressed', 'false')
    expect(page.locator('.repertoireSlot.inactive')).to_have_text(labels[1:])
    if not lead_only:
        tap('momentSet')
        expect(button('momentSet')).to_have_attribute('aria-pressed', 'true')
    tap('momentRecall')
    expect(button('momentRecall')).to_have_attribute('aria-pressed', 'true')
    assert save('saveHistory', 'after-repertoire.history.json').read_bytes() == before
    tap('history')
    if not lead_only:
        page.screenshot(path=dist/'repertoire.png', full_page=True)

    tap('record')
    expect(button('liveEvolve')).to_be_enabled(timeout=40000)
    for key in ('liveEvolve', 'midiDirect', 'midiSpace', 'midiMemory', 'midiDevelop', 'midiKeys'):
        tap(key)
    expect(button('momentSet')).to_be_disabled()
    expect(button('momentRecall')).to_be_disabled()
    memory = page.locator('.memoryReadout')
    if lead_only:
        expect(memory.locator('.memorySlot')).to_have_count(0)
        expect(memory.locator('.memoryRecall')).to_have_text('RECALL · BAR 09', timeout=55000)
        expect(page.locator('.railTitle.second .signal')).to_contain_text('BAR 09 /')
        expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 1')
        expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
        tap('stop')
        expect(button('save')).to_be_enabled(timeout=25000)
        take = json.loads(save('save', 'lead.take.json').read_bytes())
        assert steps(take['score'], 9) == steps(original, 9)
        assert save('score', 'after-lead.json').read_bytes() == backing
        report = json.loads(save('timing', 'lead-recording.json').read_bytes())
        (dist/'lead-recording.json').write_text(json.dumps(report, indent=2)+'\n')
        assert not errors, errors
        print('Lead Only recorded the first saved motif once at bar 9 and preserved the backing.')
        return
    expect(memory.locator('.memorySlot')).to_have_text('SLOT 1 / 4')
    expect(memory.locator('.memoryPart')).to_have_text('READY')
    for width in (390, 780, 940, 1180):
        page.set_viewport_size({'width': width, 'height': 1020})
        for selector in ('.momentDeck', '.preferenceRow', '.repertoireRow', '.midiDeck', '.memoryReadout'):
            assert page.locator(selector).evaluate('e => e.scrollWidth <= e.clientWidth + 1'), (selector, width)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    launches = [(5, 9, 1, 'CALL', 2), (6, 49, 2, 'ANSWER', 1)]
    for bar, origin, slot, part, partner in launches:
        expect(memory.locator('.memoryPart')).to_have_text(part, timeout=45000)
        expect(page.locator('.railTitle.second .signal')).to_contain_text(f'BAR {bar:02} /')
        expect(page.locator('.repertoireSlot.sounding')).to_have_text(labels[slot-1])
        expect(memory.locator('.memorySlot')).to_have_text(f'SLOT {slot} / 4')
        expect(memory.locator('.memoryPartner')).to_have_text(f'WITH SLOT {partner}')
        expect(memory.locator('.memorySource')).to_have_text(f'SAVED · BAR {origin:02}')
        expect(memory.locator('.memoryRecall')).to_have_text(f'RECALL · BAR {origin:02}')
        expect(memory.locator('.memoryKind')).to_have_text('LITERAL')
    page.screenshot(path=dist/'countercurrent.png', full_page=True)
    expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
    tap('midiReset')
    expect(memory.locator('.memorySlot')).to_have_count(0)
    expect(memory.locator('.memorySource')).to_have_count(0)
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 0')
    tap('midiOff')
    expect(button('midiKeys')).to_have_attribute('aria-pressed', 'false')
    tap('stop')
    expect(button('save')).to_be_enabled(timeout=25000)
    expect(button('momentRecall')).to_have_attribute('aria-pressed', 'false')
    expect(page.locator('.repertoireSlot')).to_have_text(labels)
    take = json.loads(save('save', 'repertoire.take.json').read_bytes())
    assert not take.get('monitor')
    assert steps(original, 9) != steps(original, 49)
    for bar, origin, *_ in launches:
        assert steps(take['score'], bar) == steps(original, origin), (bar, origin)
    assert save('score', 'after-repertoire.json').read_bytes() == backing
    report = json.loads(save('timing', 'repertoire-recording.json').read_bytes())
    assert [r['mode'] for r in report['passes']] == ['record']
    (dist/'repertoire-recording.json').write_text(json.dumps(report, indent=2)+'\n')
    assert not errors, errors
    print('Four ranked picks imported. Countercurrent recorded the call and answer from two different saved bars.')


def check_moment_preference(pairs):
    path = pairs/'Glide.history.json'
    source = json.loads(path.read_bytes())
    marks = [c for c in source['changes'] if c['request']['action']['kind'] == 'moment']

    def played(take, bar):
        score = take['score']
        pattern = score['performance'][bar-1]['pattern']
        return score['patterns'][pattern-1]['steps']

    rows = []
    for mark in marks:
        session = json.loads(mark['request']['action']['document'])
        rows.append(played(json.loads(session['take']), 41))
    assert len(rows) == 2 and rows[0] != rows[1]

    def open_pair(bundle, fresh=False):
        global page
        if fresh:
            page.close()
            page = studio_page()
            expect(button('open')).to_be_enabled(timeout=45000)
        load('open', bundle)
        expect(button('momentListen')).to_be_enabled(timeout=25000)
        expect(button('momentA')).to_have_text('A · V2 · 41–42')
        expect(button('momentB')).to_have_text('B · V3 · 41–42')
        expect(page.locator('.preferenceRow')).to_be_visible()
        expect(button('momentRecall')).to_have_attribute('aria-pressed', 'false')

    def check_pick(picked):
        expect(button('momentPreferA')).to_have_attribute('aria-pressed', 'false')
        expect(button('momentPreferB')).to_have_attribute('aria-pressed', 'true' if picked else 'false')
        if picked:
            expect(button('momentUnpick')).to_be_enabled()
            expect(page.locator('.savedMemory')).to_contain_text(re.compile(r'V3\b.*BAR 41\b'))
        else:
            expect(button('momentUnpick')).to_be_disabled()
            expect(button('momentRecall')).to_be_disabled()

    open_pair(path)
    check_pick(False)
    expect(button('momentPreferA')).to_be_disabled()
    expect(button('momentPreferB')).to_be_disabled()
    backing = save('score', 'before-pick.json').read_bytes()
    assert json.loads(backing) == json.loads(source['root']['source']['document'])
    tap('momentListen')
    expect(button('momentSwap')).to_be_enabled(timeout=90000)
    expect(button('momentA')).to_have_attribute('aria-pressed', 'true')
    page.wait_for_timeout(850)
    tap('momentSwap')
    expect(button('momentB')).to_have_attribute('aria-pressed', 'true')
    page.wait_for_timeout(850)
    tap('momentListen')
    expect(button('momentPreferA')).to_be_enabled()
    expect(button('momentPreferB')).to_be_enabled()
    tap('momentPreferB')
    check_pick(True)
    expect(button('momentRecall')).to_be_enabled()
    expect(button('momentRecall')).to_have_attribute('aria-pressed', 'false')
    for width in (390, 780, 940, 1180):
        page.set_viewport_size({'width': width, 'height': 1020})
        for selector in ('.momentDeck', '.preferenceRow'):
            assert page.locator(selector).evaluate('e => e.scrollWidth <= e.clientWidth + 1'), (selector, width)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    page.screenshot(path=dist/'preference.png', full_page=True)
    preferred = save('saveHistory', 'preferred.history.json')
    journal = json.loads(preferred.read_bytes())
    assert journal['root'] == source['root'] and journal['changes'][:-1] == source['changes']
    pick = journal['changes'][-1]['request']['action']
    assert pick['kind'] == 'preference' and pick['tip'] == source['tip']
    assert {pick['a'], pick['b']} == {m['id'] for m in marks}
    assert pick['preferred'] == marks[1]['id']

    # Only the preference persists. A new context must opt in to using it.
    open_pair(preferred, fresh=True)
    check_pick(True)
    assert save('score', 'after-pick.json').read_bytes() == backing
    expect(button('momentRecall')).to_be_enabled()
    tap('momentRecall')
    expect(button('momentRecall')).to_have_attribute('aria-pressed', 'true')
    tap('record')
    expect(button('liveEvolve')).to_be_enabled(timeout=40000)
    tap('liveEvolve')
    tap('midiDirect')
    tap('midiMemory')
    tap('midiDevelop')
    tap('midiKeys')
    expect(button('momentRecall')).to_be_disabled()
    memory = page.locator('.memoryReadout')
    expect(memory.locator('.memorySource')).to_have_text('SAVED · BAR 41')
    expect(memory.locator('.memoryVotes')).to_have_text('YOUR PICK')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 0')
    expect(memory.locator('.memoryRecall')).to_have_text('RECALL · BAR 41', timeout=65000)
    recalled = int(page.locator('.railTitle.second .signal').inner_text().split()[1])
    assert recalled >= 9 and (recalled - 1) % 4 == 0, recalled
    expect(memory.locator('.memoryKind')).to_have_text('LITERAL')
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 1')
    expect(page.locator('.midiNote')).to_have_text('YOU · —')
    page.screenshot(path=dist/'saved-memory.png', full_page=True)
    expect(memory.locator('.memoryRecall')).to_have_text('LISTENING')
    tap('midiReset')
    expect(memory.locator('.memorySource')).to_have_count(0)
    expect(memory.locator('.memoryReturns')).to_have_text('RETURNS · 0')
    tap('stop')
    expect(button('save')).to_be_enabled(timeout=25000)
    take = json.loads(save('save', 'saved-memory.take.json').read_bytes())
    assert not take.get('monitor')
    assert played(take, recalled) == rows[1]
    assert save('score', 'after-recall.json').read_bytes() == backing
    report = json.loads(save('timing', 'preference-recording.json').read_bytes())
    assert [r['mode'] for r in report['passes']] == ['record']
    (dist/'preference-recording.json').write_text(json.dumps(report, indent=2)+'\n')

    # Forget clears the active voice's memory. Only Clear Pick changes
    # the saved preference and that decision must survive a fresh import.
    check_pick(True)
    tap('momentUnpick')
    check_pick(False)
    cleared = save('saveHistory', 'cleared.history.json')
    actions = [c['request']['action'] for c in json.loads(cleared.read_bytes())['changes']]
    choices = [action['preferred'] for action in actions if action['kind'] == 'preference']
    assert choices == [marks[1]['id'], None], choices
    open_pair(cleared, fresh=True)
    check_pick(False)
    assert save('score', 'after-clear.json').read_bytes() == backing
    assert not errors, errors
    print('Preferred B survived History and returned V3 bar 41 in bar', recalled,
          'without input. Forget, Clear Pick and unchanged backing verified.', flush=True)


def check_moment_gallery():
    global page
    afterimage = bool(os.environ.get('ACID_PAL_AFTERIMAGE'))
    gallery = [('Literal', 9), ('Echo', 17), ('Glide', 25), ('Octave', 33)] if afterimage else [
        ('Echo', 25), ('Glide', 41), ('Octave', 49)]
    prefix = 'Afterimage-' if afterimage else ''
    if os.environ.get('ACID_PAL_COUNTERCURRENT'):
        gallery = [('Dialogue', 5), ('Peak', 9), ('Breakdown', 17), ('Return', 21), ('Octaves', 33)]
        prefix = 'Countercurrent-'
    for name, bar in gallery:
        path = dist / (prefix + name + '.history.json')
        load('open', path)
        expect(button('momentListen')).to_be_enabled(timeout=25000)
        for side, version in [('A', 2), ('B', 3)]:
            expect(button('moment' + side)).to_have_text(f'{side} · V{version} · {bar:02}–{bar+1:02}')
        if name == 'Glide':
            tap('item1')
            tap('pinLeft')
            tap('item2')
            expect(button('compareBars')).to_have_text('A/B MOMENTS')
            expect(button('findChange')).to_be_disabled()
            tap('compareBars')
        else:
            tap('momentListen')
        expect(button('momentSwap')).to_be_enabled(timeout=90000)
        expect(button('momentA')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('.railTitle.second .signal')).to_contain_text(f'BAR {bar:02} /')
        page.keyboard.press('b')
        expect(button('momentB')).to_have_attribute('aria-pressed', 'true')
        page.keyboard.press('a')
        expect(button('momentA')).to_have_attribute('aria-pressed', 'true')
        page.keyboard.press('Escape')
        expect(button('momentListen')).to_have_text('PLAY A/B')
        assert save('saveHistory', name + '.json').read_bytes() == path.read_bytes()
        assert not errors, errors
        print(name, 'played, switched on the keyboard and exported unchanged.', flush=True)
        if name != gallery[-1][0]:
            page.close()
            page = studio_page()
            expect(button('open')).to_be_enabled(timeout=45000)


def check_stopped_moments():
    path = Path(os.environ['ACID_PAL_DEVELOP'])/'Second-Nature.take.json'
    load('open', path)
    expect(button('replay')).to_be_enabled(timeout=20000)
    expect(button('momentMark')).to_be_disabled()
    for n, bar in enumerate((9, 25), start=1):
        if bar > 16:
            tap('forward')
        tap('bar' + str(bar))
        tap('inPoint')
        tap('outPoint')
        tap('momentSave')
        expect(page.locator('.momentCount')).to_have_text(f'MOMENTS · {n:02}')
    raw = save('save', 'stopped.take.json').read_bytes()
    assert raw == path.read_bytes()
    check_moment_history(9, 25, raw, capture=False)


def check_moment_history(first, second, raw, capture):
    global page
    def audition(snapshot=False):
        signal = page.locator('.railTitle.second .signal')
        expect(page.locator('.momentCount')).to_have_text('MOMENTS · 02')
        expect(page.locator('.momentQueue')).to_have_text('QUEUED · 00')
        for side, version, bar in [('A', 2, first), ('B', 3, second)]:
            expect(button('moment' + side)).to_have_text(f'{side} · V{version} · {bar:02}')
        expect(button('momentListen')).to_be_enabled()
        expect(button('momentSwap')).to_be_disabled()
        tap('momentListen')
        expect(button('momentSwap')).to_be_enabled(timeout=90000)
        expect(button('momentSwap')).to_have_text('HEAR B')
        expect(button('momentA')).to_have_attribute('aria-pressed', 'true')
        expect(signal).to_contain_text(f'BAR {first:02} /')
        page.wait_for_timeout(300)
        tap('momentSwap')
        expect(button('momentSwap')).to_have_text('HEAR A')
        expect(button('momentB')).to_have_attribute('aria-pressed', 'true')
        expect(signal).to_contain_text(f'BAR {second:02} /')
        page.wait_for_timeout(300)
        if snapshot:
            page.screenshot(path=dist/'favourites.png', full_page=True)
        tap('momentListen')
        expect(button('momentListen')).to_have_text('PLAY A/B')
        expect(button('momentSwap')).to_be_disabled()
        expect(button('play')).to_be_enabled(timeout=15000)

    for width in (390, 780, 940, 1180):
        page.set_viewport_size({'width': width, 'height': 1020})
        assert page.locator('.momentDeck').evaluate('e => e.scrollWidth <= e.clientWidth + 1'), width
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    audition()
    tap('momentA')
    expect(button('momentA')).to_have_text('A · SCORE')
    tap('momentA')
    tap('momentB')
    expect(button('momentB')).to_have_text(f'B · V2 · {first:02}')
    tap('momentB')
    expect(button('momentB')).to_have_text(f'B · V3 · {second:02}')
    if not button('saveHistory').is_visible():
        tap('history')
    bundle = save('saveHistory', 'favourites.history.json')
    history = json.loads(bundle.read_bytes())
    marks = [c['request']['action'] for c in history['changes'] if c['request']['action']['kind'] == 'moment']
    assert [(m['first'], m['last']) for m in marks] == [(first, first), (second, second)]
    assert json.loads(marks[0]['document'])['take'].encode() == raw
    assert marks[1]['document'] is None
    # Reopen in a separate browser context. Nothing can come from autosave.
    previous = page
    page = studio_page()
    previous.close()
    expect(button('open')).to_be_enabled(timeout=45000)
    load('open', bundle)
    expect(button('saveHistory')).to_be_enabled(timeout=25000)
    audition(snapshot=capture)
    assert save('saveHistory', 'heard-favourites.history.json').read_bytes() == bundle.read_bytes()
    assert not errors, errors
    print('Both saved moments selected, switched A/B and reopened with unchanged history bytes.', flush=True)


def check_duet_mix():
    # Observe the actual monitor pitch during Replay, when MIDI input is
    # deliberately unavailable. Leave the worklet and its polling rate intact.
    page.evaluate("""() => {
        window.monitorPitches = []
        const post = MessagePort.prototype.postMessage
        MessagePort.prototype.postMessage = function (value, ...args) {
            if (value === 'start') {
                const pitches = []
                monitorPitches.push(pitches)
                this.addEventListener('message', ({data}) => {
                    if (data instanceof Float64Array && data[57]) pitches.push(data[57])
                })
            }
            return post.call(this, value, ...args)
        }
    }""")
    mix = page.locator('.mixPanel')
    sliders = ['Player Cutoff', 'Player Resonance', 'Player Env Mod', 'Player Decay',
               'Player Accent', 'Astra Level', 'Player Level']
    defaults = [520, .74, .58, 215, .78, 1, 1]

    def dial(name):
        return page.get_by_role('slider', name=name, exact=True)

    def values():
        return [float(dial(name).get_attribute('aria-valuenow')) for name in sliders]

    original = save('score', 'original.json').read_bytes()
    if room := os.environ.get('ACID_PAL_DEVELOP') or os.environ.get('ACID_PAL_RECALL') or os.environ.get('ACID_PAL_ROOM'):
        title = ('Second Nature' if os.environ.get('ACID_PAL_DEVELOP') else
                 'Long Memory' if os.environ.get('ACID_PAL_RECALL') else 'Room to Play')
        expect(page.locator('.track strong')).to_contain_text(title)
        assert json.loads(original) == json.loads((Path(room)/'Starter.json').read_bytes())
    else:
        tap('duetMix')
    expect(mix.get_by_role('slider')).to_have_count(12)
    assert values() == defaults
    for width in (390, 780, 940, 1180):
        page.set_viewport_size({'width': width, 'height': 1020})
        assert mix.evaluate('e => e.scrollWidth <= e.clientWidth + 1'), width
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    astra = dial('Cutoff').get_attribute('aria-valuenow')
    for name in sliders:
        dial(name).press('PageDown')
    setup = values()
    assert all(v < d for v, d in zip(setup, defaults)), setup
    expect(dial('Cutoff')).to_have_attribute('aria-valuenow', astra)
    expect(page.locator('.channel.manual')).to_have_count(0)
    assert save('score', 'after-setup.json').read_bytes() == original
    tap('duetMix')
    expect(page.get_by_role('slider')).to_have_count(5)
    tap('record')
    expect(button('liveEvolve')).to_be_enabled(timeout=40000)
    tap('liveEvolve')
    expect(mix.get_by_role('slider')).to_have_count(12)
    expect(button('midiSpace')).to_have_attribute('aria-pressed', 'false')
    tap('midiExchange')
    expect(button('midiSpace')).to_be_disabled()
    tap('midiDirect')
    button('midiSpace').press('Space')
    expect(button('midiSpace')).to_have_attribute('aria-pressed', 'true')
    tap('midiKeys')
    expect(button('midiSpace')).to_be_disabled()
    space = page.locator('.spaceReadout')
    expect(space).to_have_text('SPACE')
    for name in sliders:
        dial(name).press('ArrowUp' if name != 'Astra Level' else 'ArrowDown')
    final = values()
    assert all(v != s for v, s in zip(final, setup))
    for key in ('astraMute', 'playerMute', 'astraSolo', 'playerSolo'):
        button(key).press('Space')
        expect(button(key)).to_have_attribute('aria-pressed', 'true')
        page.wait_for_timeout(45)
        tap(key)
        expect(button(key)).to_have_attribute('aria-pressed', 'false')
    expect(page.locator('.output .state')).to_have_text('RECORDING')
    mix.locator('.stripTitle').last.click()
    signal = page.locator('.railTitle.second .signal')
    expect(signal).not_to_have_text(signal.inner_text(), timeout=12000)
    call = int(signal.inner_text().split()[1])
    page.keyboard.press('Shift+a', delay=130)
    page.wait_for_timeout(530)
    page.keyboard.down('g')
    expect(page.locator('.midiNote')).to_have_text('YOU · G2')
    expect(page.locator('.midiStatus')).to_contain_text('ASTRA REPLY', timeout=12000)
    expect(signal).to_contain_text(f'BAR {call+1:02} /')
    expect(space).to_have_text(re.compile(r'SPACE · [1-9][0-9]* steps? freed'))
    page.screenshot(path=dist/'room-to-play.png', full_page=True)
    page.keyboard.up('g')
    expect(page.locator('.midiNote')).to_have_text('YOU · —')
    tap('stop')
    expect(button('save')).to_be_enabled(timeout=20000)
    raw = save('save', 'duet.take.json').read_bytes()
    take = json.loads(raw)
    assert 'mix' not in take['score'] and 'monitor' not in take['score']
    assert save('score', 'after-record.json').read_bytes() == original
    assert [(e['status'], e['pitch'], e['velocity']) for e in take['monitor'] if e['status']] == [
        (144, 36, 116), (128, 36, 0), (144, 43, 78), (128, 43, 0)
    ]
    for i in range(11):
        lane = [e for e in take['mix'] if e['index'] == i]
        if i < 7:
            assert lane[0]['frame'] == 0 and math.isclose(lane[0]['value'], setup[i]), lane
            assert lane[-1]['frame'] > 0 and math.isclose(lane[-1]['value'], final[i]), lane
        else:
            assert [e['value'] for e in lane] == [1, 0], lane
    tap('mixReset')
    assert values() == defaults
    tap('replay')
    expect(button('mixReset')).to_have_text('FOLLOW TAKE')
    expect(button('mixReset')).to_be_enabled(timeout=20000)
    dial('Player Cutoff').press('Home')
    expect(dial('Player Cutoff')).to_have_attribute('aria-valuenow', '40')
    tap('playerSolo')
    expect(button('playerSolo')).to_have_attribute('aria-pressed', 'true')
    tap('mixReset')
    expect(dial('Player Cutoff')).to_have_attribute('aria-valuenow', str(final[0]))
    expect(button('playerSolo')).to_have_attribute('aria-pressed', 'false')
    expect(page.locator('.output .state')).to_have_text('READY', timeout=30000)
    monitored = page.evaluate('monitorPitches')
    assert len(monitored) == 2 and all(43 in notes for notes in monitored), monitored
    assert values() == defaults
    assert save('save', 'after-replay.take.json').read_bytes() == raw
    assert save('score', 'after-replay.json').read_bytes() == original
    report = json.loads(save('timing', 'mix-timing.json').read_bytes())
    assert [r['mode'] for r in report['passes']] == ['record', 'replay']
    (dist/'mix-timing.json').write_text(json.dumps(report, indent=2)+'\n')
    assert not errors, errors
    print('Independent player dials, level, mute/solo, Space, recorded mix, monitor replay and unchanged score verified.')


def check_live_evolution():
    demo = os.environ.get('ACID_PAL_LIVE_DEMO')
    if demo:
        expect(page.locator('.track strong')).to_contain_text('Live Evolution')
        starter = Path(demo)/'Starter.json'
        assert json.loads(save('score','startup.json').read_bytes()) == json.loads(starter.read_bytes())
        tap('arc-from')
    # The 36-bar demo cannot fit an eight-scene draft at this focus.
    tap('demo')
    expect(button('arcDraft')).to_be_disabled()
    tap('arc-from')
    expect(button('arc-from')).to_have_text('FROM PEAK TIME')
    tap('record')
    key = button('liveEvolve')
    expect(key).to_be_enabled(timeout=40000)
    expect(button('arc-from')).to_be_disabled()
    key.press('Space')
    expect(key).to_have_text('EVOLVING')
    expect(button('conduct')).to_be_disabled()
    deck = page.locator('.answerDeck')
    expect(deck).to_contain_text('PEAK TIME')
    expect(deck).to_contain_text('Fill plays a one-bar call')
    for width in (390, 780, 1180):
        page.set_viewport_size({'width': width, 'height': 1060})
        assert deck.evaluate('el => el.scrollWidth <= el.clientWidth')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    roll = page.locator('.pattern')
    expect(roll.locator('.pat')).to_contain_text('Live bar', timeout=25000)
    bar, labels = roll.evaluate('''el => [
      Number(el.querySelector('.pat strong').textContent),
      Array.from(el.querySelectorAll('.scoreRoll button'), b => b.textContent)
    ]''')
    assert len(labels) == 16
    page.screenshot(path=dist/'live-evolve.png', full_page=True)
    tap('fill')
    tap('pad1')
    expect(deck).to_contain_text('CALL · FILL 01', timeout=8000)
    expect(roll.locator('.pat strong')).to_have_text('01')
    expect(roll.locator('.pat')).to_contain_text('Pattern')
    expect(key).to_have_text('EVOLVING')
    expect(roll.locator('.pat')).to_contain_text('Live bar', timeout=25000)
    tap('clearReplies')
    expect(key).to_have_text('LIVE EVOLVE')
    expect(button('conduct')).to_be_enabled()
    expect(roll.locator('.pat')).to_contain_text('Pattern', timeout=8000)
    tap('stop')
    expect(button('replay')).to_be_enabled(timeout=20000)
    score = json.loads(save('save', 'evolved.take.json').read_bytes())['score']

    def label_for(step):
        if isinstance(step, str):
            return '—' if step == 'tie' else '·'
        n = step['note']['pitch']
        pitch = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][n % 12]
        return pitch + str(n // 12 - 1) + ('↗' if step['note']['slide'] else '')

    slot = score['performance'][bar - 1]['pattern']
    assert labels == [label_for(s) for s in score['patterns'][slot - 1]['steps']]
    if demo:
        page.reload()
        page.locator('.key.edit button').click(timeout=45000)
        expect(button('open')).to_be_enabled(timeout=45000)
        tap('arc-from')
        expect(button('arc-from')).to_have_text('FROM INDUSTRIAL')
        load('open',Path(demo)/'Live-Route.history.json')
        expect(button('useRoute')).to_be_enabled()
        flag = page.locator('.journalFlag.pending')
        expect(flag).to_have_text('PENDING')
        assert flag.evaluate('el => el.clientHeight < 24')
        before = save('saveHistory','before-route.json').read_bytes()
        tap('useRoute')
        expect(button('arc-from')).to_have_text('FROM HYPNOTIC')
        expect(button('arc-via')).to_have_text('VIA PSYCHEDELIC')
        expect(button('arc-to')).to_have_text('TO PEAK TIME')
        assert before == save('saveHistory','after-route.json').read_bytes()
        tap('play')
        expect(button('liveEvolve')).to_be_enabled(timeout=40000)
        tap('liveEvolve')
        expect(deck).to_contain_text('HYPNOTIC')
        cutoff = page.get_by_role('slider', name='Cutoff', exact=True)
        cutoff.press('Home')
        page.wait_for_timeout(600)
        cutoff.press('End')
        expect(deck).to_contain_text('HYPNOTIC → PSYCHEDELIC', timeout=25000)
        expect(deck).to_contain_text('Lift')
        page.screenshot(path=dist/'live-route.png', full_page=True)
        cutoff.press('Home')
        expect(deck).to_contain_text('Breakdown', timeout=25000)
        tap('reset')
        expect(deck).to_contain_text('Motif recall', timeout=25000)
        tap('stop')
        expect(button('saveHistory')).to_be_enabled()
        assert before == save('saveHistory','after-live.json').read_bytes()
    assert not errors, errors
    print('Live Evolve, generated notes, one-bar fill, cut and matching recorded row verified.')


def check_conductor(base):
    load('open', base)
    expect(screen).to_contain_text('Ghost')
    tap('record')
    expect(button('conduct')).to_be_enabled(timeout=40000)
    tap('conduct')
    deck = page.locator('.answerDeck')
    expect(button('conduct')).to_have_text('GUIDING')
    expect(deck).to_contain_text('BUILD', timeout=25000)
    tap('reply1')
    expect(deck).to_contain_text('Bar 9')
    expect(deck).to_contain_text('ANSWER · Slingshot', timeout=22000)
    expect(deck).to_contain_text('DROP')
    page.screenshot(path=dist/'conductor.png', full_page=True)
    tap('clearReplies')
    expect(button('conduct')).to_have_text('CONDUCT')
    tap('stop')
    expect(button('replay')).to_be_enabled(timeout=20000)
    take = json.loads(save('save', 'guided.take.json').read_bytes())
    assert len(take['moves']) > 100
    assert not errors, errors
    print('Guided build, bar 9 reply, cut and take verified.')


def check_record(base):
    load('open', base)
    expect(screen).to_contain_text('Ghost')
    tap('record')
    expect(button('reply1')).to_be_enabled(timeout=40000)
    tap('reply1')
    expect(page.locator('.answerDeck')).to_contain_text('ANSWER · Slingshot', timeout=20000)
    page.wait_for_timeout(3600)
    tap('stop')
    expect(button('promote')).to_be_enabled(timeout=20000)
    raw = save('save', 'heard.json').read_bytes()
    tap('promote')
    expect(screen).to_contain_text('Promoted take')
    bundle = save('saveHistory', 'promoted.json')
    receipt(bundle, 'recorded')
    tap('older')
    expect(screen).to_contain_text('Session')
    tap('restoreVersion')
    tap('restoreVersion')
    expect(button('replay')).to_be_enabled()
    assert save('save', 'restored.json').read_bytes() == raw
    tap('replay')
    page.wait_for_timeout(2600)
    tap('stop')
    expect(button('replay')).to_be_enabled()
    assert not errors, errors
    print('Recorded, promoted, round-tripped, restored and replayed a live answer.')


def check_live(base, incoming):
    load('open',base)
    expect(screen).to_contain_text('Ghost')
    before=save('saveHistory','before-live.json').read_bytes()
    tap('play')
    deck=page.locator('.answerDeck')
    expect(button('reply0')).to_be_enabled(timeout=40000)
    expect(deck).to_contain_text('Ghost')
    tap('reply0')
    tap('reply1')
    expect(deck).to_contain_text('ANSWER · Ghost',timeout=20000)
    page.screenshot(path=dist/'live.png',full_page=True)
    tap('clearReplies')
    expect(deck).to_contain_text('CALL · CHAIN',timeout=16000)
    expect(button('loadReplies')).to_be_enabled()
    load('loadReplies',incoming)
    expect(deck).to_contain_text('SoftLanding')
    # Model only the directory picker. The verified journal, audio worklet,
    # transport and UI commands run in the actual player.
    page.evaluate("""text=>{
      window.jamFiles=new Map()
      window.newBatch=new File([text],'jam.astra-6-3.live.history.json')
      const dir={
        async *keys(){yield* window.jamFiles.keys()},
        getDirectoryHandle:async()=>dir,
        getFileHandle:async name=>{
          if(!window.jamFiles.has(name)) throw new DOMException('missing','NotFoundError')
          return {getFile:async()=>window.jamFiles.get(name)}
        }
      }
      window.showDirectoryPicker=async()=>dir
    }""", incoming.read_text())
    tap('linkReplies')
    expect(deck).to_contain_text('ASTRA · LINKED')
    page.evaluate("window.jamFiles.set(window.newBatch.name,window.newBatch);true")
    expect(deck).to_contain_text('ANSWER · SoftLanding',timeout=20000)
    page.evaluate("window.jamFiles.set('.mcp-control',new File(['KR'],'.mcp-control'));true")
    expect(status).to_contain_text('MCP control changed',timeout=15000)
    expect(deck).to_contain_text('CALL · CHAIN',timeout=16000)
    tap('stop')
    expect(button('saveHistory')).to_be_enabled()
    assert before==save('saveHistory','after-live.json').read_bytes()
    assert not errors, errors
    print('Live replies, manual override, new MCP publication, kill/resume and exact journal passed')


def check_personalities():
    if os.environ.get('ACID_PAL_EVOLUTION'):
        expect(page.locator('.track strong')).to_contain_text('Double Return')
        demo = Path(os.environ['ACID_PAL_EVOLUTION']) / 'Evolution.json'
        page.screenshot(path=dist/'double-return.png', full_page=True)
        assert json.loads(save('score', 'opening.json').read_bytes()) == json.loads(demo.read_bytes())
        tap('play')
        expect(button('stop')).to_be_enabled()
        tap('stop')
        expect(button('arcDraft')).to_be_enabled()
        tap('arcDraft')
        expect(page.locator('.reviewNote')).to_contain_text('Accept applies all scenes')
        expect(button('approve')).to_be_disabled()
        tap('closePlan')
        page.reload()
        page.locator('.key.edit button').click(timeout=45000)
        expect(button('harmonica')).to_be_enabled(timeout=45000)
    tap('harmonica')
    tap('span49')
    row = page.locator('.personalityRow')
    arc = page.locator('.evolutionRow')
    expect(arc).to_contain_text('BARS 49–112')
    expect(button('arcDraft')).to_be_enabled()
    expect(row).to_contain_text('BARS 49–56')
    tap('bar51')
    tap('outPoint')
    expect(row).to_contain_text('BARS 49–51')
    expect(arc).to_contain_text('MARK 4–8 BARS')
    expect(button('arcDraft')).to_be_disabled()
    tap('span49')
    expect(row).to_contain_text('BARS 49–56')
    for width in (390, 780, 1180):
        page.set_viewport_size({'width': width, 'height': 1060})
        assert row.evaluate('el => el.scrollWidth <= el.clientWidth')
        assert arc.evaluate('el => el.scrollWidth <= el.clientWidth')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=dist/'personalities.png', full_page=True)
    tap('history')
    initial = receipt(save('saveHistory', 'source.json'), 'initial')
    names = ['Hypnotic', 'Industrial', 'Psychedelic', 'PeakTime']
    for name in names:
        key = 'style' + name
        expect(button(key)).to_be_enabled()
        if name == 'Hypnotic':
            button(key).press('Enter')
        else:
            tap(key)
        expect(screen).to_contain_text(name)
        expect(page.locator('.reviewNote')).to_contain_text('49–56 in full')
        expect(button('approve')).to_be_disabled()
        expect(button('styleHypnotic')).to_be_disabled()
        tap('closePlan')
    tap('styleHypnotic')
    expect(screen).to_contain_text('Hypnotic')
    tap('closePlan')
    result = receipt(save('saveHistory', 'styles.history.json'), 'styles')
    assert result['head'] == initial['head']
    assert len(result['proposals']) == len(initial['proposals']) + 4
    assert all(p['state'] == 'pending' for p in result['proposals'])
    button('arc-from').press('Space')
    expect(button('arc-from')).to_have_text('FROM PEAK TIME')
    tap('arc-via')
    expect(button('arc-via')).to_have_text('VIA INDUSTRIAL')
    tap('arc-to')
    expect(button('arc-to')).to_have_text('TO PSYCHEDELIC')
    button('arcDraft').press('Enter')
    expect(page.locator('.reviewNote')).to_contain_text('Accept applies all scenes')
    expect(screen).to_contain_text('BREAKDOWN')
    expect(screen).to_contain_text('105–112')
    expect(button('arcDraft')).to_be_disabled()
    expect(button('approve')).to_be_disabled()
    tap('closePlan')
    expect(button('findChange')).to_have_text('FIRST SCENE')
    saved = receipt(save('saveHistory', 'arc.history.json'), 'arc')
    assert saved['head'] == initial['head']
    assert len(saved['proposals']) == len(result['proposals']) + 1
    assert all(p['state'] == 'pending' for p in saved['proposals'])
    assert not errors, errors
    print('Four styles, eight-scene draft, keyboard, responsive range, A/B gate and unchanged head verified.')


def check_timeline(sent):
    load('open',sent)
    expect(button('versions')).to_have_text('VERSIONS · 3',timeout=30000)
    tap('versions')
    graph=page.locator('.lineage')
    expect(graph).to_contain_text('RESTORED FROM')
    expect(button('path2')).to_contain_text('Opening')
    tap('path2')
    expect(graph).to_contain_text('DoublePeak')
    expect(graph).to_contain_text('Shade')
    tap('pinLeft')
    for width in (390,780,1180):
        page.set_viewport_size({'width':width,'height':1060})
        page.wait_for_timeout(200)
        assert graph.evaluate('el => el.scrollWidth <= el.clientWidth')
    page.screenshot(path=dist/'timeline.png',full_page=True)
    tap('path2')
    expect(screen).to_contain_text('Shade')
    tap('path0')
    tap('path1')
    expect(graph).to_contain_text('ACCEPTED FROM')
    tap('findChange')
    expect(button('closePlan')).to_be_enabled()
    tap('closePlan')
    assert save('saveHistory','inspected.json').read_bytes()==sent.read_bytes()
    tap('versions')
    tap('path0')
    tap('restoreVersion')
    tap('restoreVersion')
    expect(button('versions')).to_have_text('VERSIONS · 4')
    assert not errors, errors
    print('Timeline, plan selection, pinned comparison, read-only export and restore passed.')


def check_scene_desk(sent):
    load('open', sent)
    expect(button('mergeOpen')).to_be_enabled(timeout=30000)
    tap('mergeOpen')
    expect(button('mergeStage')).to_be_disabled()
    tap('mergePick-0-0')
    tap('mergeClose')
    assert save('saveHistory','unchanged.json').read_bytes() == sent.read_bytes()
    tap('mergeOpen')
    for i, src in enumerate([0,0,0,0,1,1,1,2]):
        tap(f'mergePick-{src}-{i}')
    tap('mergeFocus-41')
    for width in [390,1180]:
        page.set_viewport_size({'width':width,'height':1060})
        page.wait_for_timeout(350)
        page.locator('.mergeDesk').screenshot(path=dist/f'merge{width}.png')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    tap('mergeJoin-33')
    tap('mergeStop')
    expect(button('mergeStage')).to_be_disabled()
    expect(button('mergeJoin-33')).not_to_contain_text('✓')
    for n in [33,57,65]:
        tap('mergeJoin-'+str(n))
        expect(button('sideA')).to_be_enabled(timeout=30000)
        if n==33:
            tap('sideA')
            page.wait_for_timeout(2150)
            expect(button('mergeStop')).not_to_contain_text('✓')
            tap('sideB')
        expect(button('mergeStop')).to_contain_text('✓',timeout=15000)
        tap('mergeStop')
        expect(button('mergeJoin-'+str(n))).to_contain_text('✓')
    expect(button('mergeStage')).to_be_enabled()
    page.screenshot(path=dist/'ready.png',full_page=True)
    tap('mergeStage')
    expect(screen).to_contain_text('BUILD 41–48 / Flare')
    expect(button('approve')).to_be_disabled()
    staged=save('saveHistory','staged.history.json')
    check=receipt(staged,'staged')
    assert all(p['state']=='pending' for p in check['proposals'])
    assert check['head']==check['initial']
    tap('reviewPlay')
    expect(button('sideA')).to_contain_text('✓',timeout=50000)
    tap('sideB')
    expect(button('sideB')).to_contain_text('✓',timeout=40000)
    tap('stop')
    tap('approve')
    expect(screen).to_contain_text('ACCEPTED')
    accepted=receipt(save('saveHistory','kept.history.json'),'kept')
    assert accepted['revision']=='67'
    assert [p['state'] for p in accepted['proposals']]==['stale']*(len(check['proposals'])-1)+['accepted']
    tap('undo')
    original=json.loads((root/'compositions/ap-001/the-harmonica.json').read_bytes())
    assert json.loads(save('score','undo-merge.json').read_bytes()) == original
    assert not errors, errors
    print('Draft cancellation, all joins, staging, approval and undo verified.')


def check_arc(sent, example='undertow'):
    name, opening, closing, bars, revision = {
        'merge': ('Nightfall', 'BREAKDOWN 25–32 / Dusk', 'RETURN 57–64 / Ember', list(range(1,65,8)), '67'),
        'long_arc': ('Flare', 'RETURN 1–8', 'RETURN 57–64', list(range(1,65,8)), '67'),
        'directions': ('Surge', 'BREAKDOWN 1–2', 'RETURN 13–16', [1, 3, 5, 9, 13], '68'),
        'afterglow': ('Rise-', 'BREAKDOWN 14–15', 'RETURN 20–21', [14, 16, 18, 20], '68'),
        'undertow': ('Undertow', 'BREAKDOWN 49–52', 'RETURN 161–164', [49, 93, 97, 161], '67'),
    }[example]
    load('open', sent)
    for expected in [name, opening, closing]:
        expect(screen).to_contain_text(expected)
    tap('findChange')
    for bar in bars + bars[:1]:
        expect(screen).to_contain_text(f'Bar {bar} /')
        expect(button('approve')).to_have_count(0)
        tap('nextChange')
    tap('closePlan')
    tap('comparePlan')
    expect(button('approve')).to_be_disabled()
    expect(page.locator('.reviewNote')).to_contain_text('Accept applies all scenes')
    page.screenshot(path=dist/'arc.png',full_page=True)
    tap('reviewPlay')
    expect(button('sideB')).to_be_enabled(timeout=90000)
    expect(button('sideA')).to_contain_text('✓',timeout=27000)
    tap('sideB')
    expect(button('sideB')).to_contain_text('✓',timeout=27000)
    tap('stop')
    expect(button('approve')).to_be_enabled()
    tap('approve')
    expect(screen).to_contain_text('ACCEPTED')
    voted=save('saveHistory','accepted.history.json')
    status=json.loads(subprocess.check_output([cli,'history',tmp/'returned','import',voted,'--after',sent]))
    assert status['revision'] == revision and not errors
    if example == 'merge':
        assert [p['state'] for p in status['proposals']] == ['stale']*3 + ['accepted']
        tap('undo')
        original = json.loads((root/'compositions/ap-001/the-harmonica.json').read_bytes())
        assert json.loads(save('score','undo-merge.json').read_bytes()) == original
        print('Merged arrangement undo verified')
    print('Scene navigation, playback, approval and descendant verified')


def check_passage():
    tap('harmonica')
    tap('history')
    tap('older')
    before = save('saveHistory', 'before.history.json').read_bytes()
    tap('findChange')
    expect(screen).to_contain_text('Step 10')
    expect(screen).to_contain_text('81, 82, 83, 85, 86, 89, 90, 93, 97, 99')
    expect(button('approve')).to_have_count(0)
    tap('nextChange')
    expect(screen).to_contain_text('Bar 82 /')
    expect(page.locator('.reviewNote')).to_contain_text('Bars 81–83')
    page.screenshot(path=dist/'passage.png', full_page=True)
    tap('reviewPlay')
    expect(button('sideB')).to_be_enabled(timeout=90000)
    expect(button('nextChange')).to_be_disabled()
    tap('sideB')
    page.wait_for_timeout(450)
    tap('stop')
    tap('closePlan')
    tap('pinLeft')
    expect(button('compareBars')).to_be_disabled()
    tap('newer')
    tap('span81')
    tap('compareBars')
    expect(page.locator('.reviewNote')).to_contain_text('Bars 81–96')
    expect(screen).to_contain_text('Bar 81 /')
    expect(button('approve')).to_have_count(0)
    tap('closePlan')
    assert before == save('saveHistory', 'after.history.json').read_bytes()
    tap('vary')
    tap('older')
    tap('compareBars')
    expect(screen).to_contain_text('COMPARE')
    expect(button('approve')).to_have_count(0)
    tap('closePlan')
    page.reload()
    page.locator('.key.edit button').click(timeout=45000)
    expect(button('harmonica')).to_be_enabled(timeout=45000)


def check_follow(base):
    load('open', base)
    fixture = base.name.split('.')[0]
    name = {'Callback': 'Callback-take-16', 'Follow8': 'Echo-take-8', 'Follow12': 'Release-take-12', 'Exchange': 'Echo-jam-92'}[fixture]
    expect(screen).to_contain_text(name)
    if fixture == 'Callback':
        # The source session has an attached take. Keep the file unchanged
        # and free the deck for a live launch on this disposable copy.
        tap('clear')
        expect(button('clear')).to_have_text('CLEAR A?')
        tap('clear')
    else:
        before = save('saveHistory', 'before.history.json').read_bytes()
    tap('play')
    expect(button('reply0')).to_be_enabled(timeout=40000)
    expect(button('reply0')).to_contain_text(name[:14])
    tap('reply0')
    expect(page.locator('.answerDeck')).to_contain_text('ANSWER · ' + name[:14], timeout=20000)
    tap('stop')
    expect(button('play')).to_be_enabled(timeout=20000)
    if fixture != 'Callback':
        assert before == save('saveHistory', 'after.history.json').read_bytes()
    tap('comparePlan')
    tap('reviewPlay')
    expect(button('sideA')).to_contain_text('✓', timeout=45000)
    tap('sideB')
    expect(button('sideB')).to_contain_text('✓', timeout=25000)
    tap('stop')
    expect(button('approve')).to_be_enabled()
    initial = receipt(base, 'initial')
    heard = receipt(save('saveHistory', 'heard.history.json'), 'heard')
    assert heard['head'] == initial['head'] and heard['last_record'] != initial['last_record']
    assert [p['state'] for p in heard['proposals']] == [p['state'] for p in initial['proposals']]
    assert sum(p['state'] == 'pending' for p in heard['proposals']) == {'Callback': 1, 'Exchange': 2}.get(fixture, 3)
    assert not errors, errors
    print(name, 'live launch and full A/B verified, unchanged head and votes.')


def check_response(base):
    load('open', base)
    expect(screen).to_contain_text('Release-80')
    expect(button('proposals')).to_have_text('PLANS · 3')
    before = save('saveHistory', 'before.history.json').read_bytes()
    tap('play')
    for index, name in enumerate(('Release', 'Build', 'Echo')):
        key = button('reply' + str(index))
        expect(key).to_be_enabled(timeout=30000)
        expect(key).to_contain_text(name)
    tap('reply1')
    expect(page.locator('.answerDeck')).to_contain_text('ANSWER · Build', timeout=20000)
    tap('stop')
    expect(button('play')).to_be_enabled(timeout=20000)
    assert before == save('saveHistory', 'after.history.json').read_bytes()
    tap('comparePlan')
    tap('reviewPlay')
    expect(button('sideA')).to_contain_text('✓', timeout=45000)
    tap('sideB')
    expect(button('sideB')).to_contain_text('✓', timeout=25000)
    tap('stop')
    expect(button('approve')).to_be_enabled()
    status = receipt(save('saveHistory', 'heard.history.json'), 'heard')
    assert all(plan['state'] == 'pending' for plan in status['proposals'])
    assert not errors, errors
    print('Three replies, live Build, unchanged source, full Release A/B and pending votes verified.')


def check_jam():
    tap('jam')
    expect(button('proposals')).to_have_text('PLANS · 3')
    expect(screen).to_contain_text('Ghost')
    expect(screen).to_contain_text('82 [15]')
    tap('older')
    expect(screen).to_contain_text('Slingshot')
    tap('older')
    expect(screen).to_contain_text('Rattler')
    expect(screen).to_contain_text('84 [3, 9, 16]')
    tap('newer')
    sent = save('saveHistory', 'jam-start.history.json')
    before = receipt(sent, 'jam-start')
    assert all(p['state']=='pending' for p in before['proposals'])
    tap('comparePlan')
    for width in [390, 780, 1180]:
        page.set_viewport_size({'width':width, 'height':1100})
        page.wait_for_timeout(200)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('.journalScreen').evaluate('el => el.scrollWidth <= el.clientWidth')
    expect(page.locator('.reviewNote')).to_contain_text('81–84 in full')
    page.screenshot(path=dist/'jam-01.png', full_page=True)
    tap('reviewPlay')
    expect(button('sideB')).to_be_enabled(timeout=90000)
    expect(button('jam')).to_be_disabled()
    expect(button('sideA')).to_contain_text('✓',timeout=20000)
    tap('sideB')
    expect(button('sideB')).to_contain_text('✓',timeout=22000)
    tap('stop')
    expect(button('approve')).to_be_enabled()
    tap('approve')
    expect(screen).to_contain_text('ACCEPTED')
    voted = save('saveHistory','jam-selected.history.json')
    status = json.loads(subprocess.check_output([cli,'history',tmp/'returned','import',voted,'--after',sent]))
    assert status['revision']=='67'
    assert [p['state'] for p in status['proposals']]==['stale','accepted','stale']
    assert status['proposals'][1]['render']['frames']==486761
    tap('undo')
    original = json.loads((root/'compositions/ap-001/the-harmonica.json').read_bytes())
    assert json.loads(save('score','undo-jam.json').read_bytes())==original
    print('Jam 01 heard both complete phrases, verified a descendant and restored every original bar.',flush=True)
    page.reload()
    page.locator('.key.edit button').click(timeout=45000)
    expect(button('jam')).to_be_enabled(timeout=45000)


def check_song_plans():
    tap('harmonica')
    tap('history')
    expect(screen).to_contain_text('Bar 81 only')
    expect(screen).to_contain_text('Copy 13 → 21')
    expect(screen).to_contain_text('A♯2 10/12 → D3 10/12 acc')
    uses = '81, 82, 83, 85, 86, 89, 90, 93, 97, 99'
    expect(screen).to_contain_text('Source bars ' + uses)
    for width in [390, 780, 1180]:
        page.set_viewport_size({'width':width, 'height':1020})
        page.wait_for_timeout(200)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('.journalPanel').evaluate('el => el.scrollWidth <= el.clientWidth')
    tap('older')
    expect(screen).to_contain_text('All 10 uses')
    expect(screen).to_contain_text('Affected bars ' + uses)
    tap('older')
    expect(screen).to_contain_text('Bar 89 only')
    tap('older')
    expect(screen).to_contain_text('Cutoff · Resonance · Env Mod · Decay · Accent')
    tap('older')
    expect(screen).to_contain_text('Bar 93 only')
    tap('proposals')
    expect(screen).to_contain_text('Bar 81 only')
    pending = receipt(save('saveHistory', 'example.history.json'), 'built-in')
    assert all(p['state']=='pending' for p in pending['proposals'])
    assert len(pending['proposals']) == 6 and pending['head'] == pending['initial']
    tap('comparePlan')
    expect(button('approve')).to_be_disabled()
    page.screenshot(path=dist/'pattern-review.png', full_page=True)
    tap('reviewPlay')
    expect(button('sideB')).to_be_enabled(timeout=90000)
    # The first bar is a lead-in. Brief playback alone must not count.
    page.wait_for_timeout(300)
    expect(button('sideA')).not_to_contain_text('✓')
    expect(button('sideA')).to_contain_text('✓', timeout=15000)
    tap('sideB')
    expect(button('sideB')).to_contain_text('✓', timeout=15000)
    expect(button('approve')).to_be_disabled()
    tap('stop')
    expect(button('approve')).to_be_enabled()
    tap('approve')
    expect(screen).to_contain_text('ACCEPTED')
    after = receipt(save('saveHistory','single.history.json'), 'single')
    assert [p['state'] for p in after['proposals']]==['stale']*5+['accepted']
    ref = after['proposals'][-1]['render']
    assert ref['format'] == 'evolution-window-f32le/1' and ref['a'] != ref['b']
    assert (ref['first'],ref['last']) == (80,82)
    score = json.loads(save('score','single.json').read_bytes())
    original = json.loads((root/'compositions/ap-001/the-harmonica.json').read_bytes())
    assert score['revision']==67 and len(score['patterns'])==21
    assert score['patterns'][:-1]==original['patterns']
    assert score['patterns'][20]['steps'][9]['note']['pitch']==50
    assert score['performance'][80]['pattern']==21
    score['performance'][80]['pattern']=13
    assert score['performance']==original['performance']
    tap('older')
    expect(screen).to_contain_text('STALE')
    tap('comparePlan')
    expect(button('approve')).to_have_count(0)
    tap('closePlan')
    tap('undo')
    assert json.loads(save('score','undo-local.json').read_bytes()) == original
    tap('proposals')
    expect(screen).to_contain_text('ACCEPTED')
    tap('older')
    expect(screen).to_contain_text('STALE')
    save('saveHistory','restored-local.history.json')
    print('All ten uses, lead-in, A/B gate, one-slot edit, staleness and exact undo passed.',flush=True)
    page.reload()
    page.locator('.key.edit button').click(timeout=45000)
    expect(button('harmonica')).to_be_enabled(timeout=45000)


with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
    tmp = Path(work)
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                 args=['--mute-audio', '--disable-gpu'])
    try:
        page = studio_page()
        status = page.locator('[role=status]').last
        screen = page.locator('.journalScreen')
        label = page.locator('.projectRow .stripTitle')
        entry = page.get_by_label('Checkpoint name')
        expect(button('harmonica')).to_be_enabled(timeout=45000)
        if os.environ.get('ACID_PAL_PERSONALITY'):
            check_personalities()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_TIMELINE'):
            check_timeline(Path(os.environ['ACID_PAL_TIMELINE']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_DESK'):
            check_scene_desk(Path(os.environ['ACID_PAL_DESK']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_FOLLOW'):
            check_follow(Path(os.environ['ACID_PAL_FOLLOW']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_RESPONSE'):
            check_response(Path(os.environ['ACID_PAL_RESPONSE']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_BUFFER'):
            check_buffer(Path(os.environ['ACID_PAL_BUFFER']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_MIDI_TIMING'):
            compare_midi_timing()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_MEMORY_CHECK'):
            check_motif_memory()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_DEVELOP_CHECK'):
            check_motif_memory(develop=True)
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_REPERTOIRE_CHECK'):
            check_repertoire(Path(os.environ['ACID_PAL_REPERTOIRE']),
                             lead_only=os.environ['ACID_PAL_REPERTOIRE_CHECK'] == 'lead')
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_BORROW_CHECK'):
            check_borrowed_pick(Path(os.environ['ACID_PAL_PICKS']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_PREFERENCE_CHECK'):
            check_moment_preference(Path(os.environ['ACID_PAL_PAIRS']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_GALLERY_CHECK'):
            check_moment_gallery()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_FAVOURITES_CHECK'):
            check_stopped_moments()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_MIX_CHECK'):
            check_duet_mix()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_MIDI_CHECK'):
            check_midi_exchange()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_LIVE_EVOLVE'):
            check_live_evolution()
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_CONDUCT_TIMING'):
            compare_conductor_timing(Path(os.environ['ACID_PAL_CONDUCT_TIMING']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_CONDUCT'):
            check_conductor(Path(os.environ['ACID_PAL_CONDUCT']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_RECORD'):
            check_record(Path(os.environ['ACID_PAL_RECORD']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_LIVE'):
            check_live(Path(os.environ['ACID_PAL_LIVE']), Path(os.environ['ACID_PAL_REPLY']))
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_MERGE'):
            check_arc(Path(os.environ['ACID_PAL_MERGE']), example='merge')
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_LONG_ARC'):
            check_arc(Path(os.environ['ACID_PAL_LONG_ARC']), example='long_arc')
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_DIRECTIONS'):
            check_arc(Path(os.environ['ACID_PAL_DIRECTIONS']), example='directions')
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_AFTERGLOW'):
            check_arc(Path(os.environ['ACID_PAL_AFTERGLOW']), example='afterglow')
            raise SystemExit(0)
        if os.environ.get('ACID_PAL_ARC'):
            check_arc(Path(os.environ['ACID_PAL_ARC']))
            raise SystemExit(0)
        check_passage()
        check_jam()
        check_song_plans()
        tap('harmonica')
        tap('history')
        expect(screen).to_contain_text('Bar 81 only')
        expect(button('proposals')).to_have_text('PLANS · 6')
        for _ in range(5):
            tap('older')
        expect(screen).to_contain_text('Mirage → Signals')
        expect(screen).to_contain_text('Bars 81–120')
        expect(screen).to_contain_text('Resonance')
        for width in [390, 780, 1180]:
            page.set_viewport_size({'width':width, 'height':1020})
            page.wait_for_timeout(150)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('.journalPanel').evaluate('el => el.scrollWidth <= el.clientWidth')
        page.screenshot(path=dist/'history.png', full_page=True)
        tap('versions')
        expect(screen).to_contain_text('original')
        entry.fill('wrong name')
        expect(button('checkpoint')).to_be_disabled()
        entry.fill('B-start')
        entry.press('Enter')
        expect(screen).to_contain_text('B-start')
        tap('vary')
        tap('proposals')
        expect(screen).to_contain_text('STALE')
        tap('comparePlan')
        expect(button('approve')).to_have_count(0)
        tap('closePlan')
        tap('versions')
        tap('older')
        tap('restoreVersion')
        expect(button('restoreVersion')).to_have_text('CONFIRM?')
        tap('newer')
        tap('older')
        expect(button('restoreVersion')).to_have_text('RESTORE')
        tap('restoreVersion')
        tap('restoreVersion')
        expect(screen).to_contain_text('Restored')
        expect(button('versions')).to_have_text('VERSIONS · 3')
        reload()
        expect(screen).to_contain_text('STALE')
        bundle = save('saveHistory', 'stale.json')
        info = receipt(bundle, 'restore')
        assert info['head'] != info['initial'] == info['checkpoints']['B-start']
        assert info['proposals'][0]['state'] == 'stale'
        damaged = json.loads(bundle.read_bytes())
        damaged['changes'].pop()
        (tmp/'bad.json').write_text(json.dumps(damaged))
        load('open', tmp/'bad.json')
        expect(status).to_contain_text('incomplete song bundle')
        assert save('saveHistory', 'still.json').read_bytes() == bundle.read_bytes()
        print('Stale plan, bound confirmation, reload and damaged import passed.', flush=True)

        tap('song')
        load('importPlan', root/'compositions/ap-001/pressure.review.json')
        expect(screen).to_contain_text('PENDING')
        tap('closePlan')
        tap('comparePlan')
        expect(button('approve')).to_be_disabled()
        hear()
        expect(button('approve')).to_be_enabled()
        expect(screen).to_contain_text('48 kHz')
        page.screenshot(path=dist/'review.png', full_page=True)
        pending = receipt(save('saveHistory', 'pending.json'), 'pending')
        proposal = pending['proposals'][0]
        render = proposal['render']
        assert proposal['state'] == 'pending' and pending['head'] == pending['initial']
        assert render['rate'] == 48000 and render['edge_frames'] == 96
        assert render['frames'] == 640000 and render['crossfade_ms'] == 8
        assert len(render['a']) == len(render['b']) == 64 and render['a'] != render['b']
        reload()
        expect(button('approve')).to_be_disabled()
        hear()
        expect(button('approve')).to_be_enabled()
        tap('approve')
        expect(screen).to_contain_text('ACCEPTED')
        accepted = receipt(save('saveHistory', 'accepted.history.json'), 'accepted')
        assert accepted['proposals'][0]['render'] == render
        assert accepted['proposals'][0]['state'] == 'accepted'
        assert accepted['head'] != pending['head']
        tap('demo')
        load('open',tmp/'accepted.history.json')
        expect(screen).to_contain_text('ACCEPTED')
        tap('comparePlan')
        expect(button('approve')).to_have_count(0)
        hear()
        tap('closePlan')
        assert save('saveHistory','after.json').read_bytes() == (tmp/'accepted.history.json').read_bytes()
        load('open', tmp/'pending.json')
        expect(screen).to_contain_text('PENDING')
        tap('comparePlan')
        tap('reject')
        expect(screen).to_contain_text('REJECTED')
        rejected = receipt(save('saveHistory','rejected.json'), 'reject')
        assert rejected['head'] == pending['head']
        assert rejected['proposals'][0]['state'] == 'rejected'
        print('A/B fingerprints, playback after recovery, accept, replay and reject passed.', flush=True)

        tap('example')
        tap('sideB')
        entry.fill('Pair')
        tap('checkpoint')
        expect(screen).to_contain_text('A/B takes')
        tap('sideA')
        tap('older')
        tap('restoreVersion')
        tap('restoreVersion')
        expect(screen).to_contain_text('Restored')
        expect(button('versions')).to_have_text('VERSIONS · 4')
        tap('older')
        expect(screen).to_contain_text('A/B takes')
        tap('restoreVersion')
        tap('restoreVersion')
        expect(button('sideB')).to_be_enabled()
        project = json.loads(save('project','pair.json').read_bytes())
        assert project['take'] and project['alternate'] and not project['sideB']
        assert not errors, errors
        print('Restore retained the current pair and its selected side.', flush=True)
    finally:
        browser.close()
