"""Run the packaged Chain page in WebKit against the Rust device-free test host.

ACID_PAL_MAC=1 npm run chain, then python3 check_native_chain.py. Set
ACID_PAL_REPERTOIRE to the directory of Repertoire.history.json to exercise
the four-slot call and response. No output device or MCP project required.
"""
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
dist = Path(os.environ.get('ACID_PAL_DIST', root / 'player/dist')).resolve()
fixture = os.environ.get('ACID_PAL_REPERTOIRE')
cmd = ['cargo', 'test', '--locked', '--release', '--features', 'studio,arrangement',
       '--bin', 'acid-pal-studio', 'jam::webkit::offline_bridge', '--', '--exact',
       '--ignored', '--nocapture']
errors = []
sent = []
changes = []


def command(message):
    sent.append(json.loads(message)['kind'])
    if sent[-1] != 'read':
        print('Native command', sent[-1], flush=True)
    host.stdin.write(message + '\n')
    host.stdin.flush()
    for line in host.stdout:
        if line.startswith('ACID-REPLY '):
            reply = line[len('ACID-REPLY '):]
            if sent[-1] == 'read':
                packet = json.loads(reply)['packet']
                status = (int(packet[5]), int(packet[88]), int(packet[78]))
                if not changes or changes[-1] != status:
                    changes.append(status)
                    print('Bar, role and motif', status, flush=True)
            return reply
    raise RuntimeError('Rust test host stopped')


def button(key):
    return page.locator('.key.' + key + ' button')


def tap(*keys):
    for key in keys:
        print('Press', key, flush=True)
        expect(button(key)).to_be_enabled(timeout=20000)
        button(key).click(timeout=18000)


def landmarks():
    # Default native content area. Avoid assumptions about browser chrome.
    return page.evaluate("""() => {
        const root = document.documentElement
        if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight || scrollY || scrollX)
            throw Error('Perform exceeds the WebKit viewport')
        const boxes = [...document.querySelectorAll(
            '.key.stop button, .padRail button, .mixPanel [role=slider]'
        )].map(control => {
            const {x, y, width, height} = control.getBoundingClientRect()
            if (!width || !height) throw Error('Missing performance control')
            return [x, y, width, height]
        })
        if (boxes.length !== 29) throw Error('Expected Stop, 16 pads and 12 dials')
        return boxes
    }""")


def check():
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: print(m.text[:225], flush=True) if m.type == 'error' else None)
    page.expose_function('jam', command)
    page.add_init_script("""
      window.saved = []
      const signal = key => document.documentElement.dataset[key] = '1'
      new MutationObserver(() => {
        const part = document.querySelector('.memoryPart')?.textContent
        if (part === 'CALL' || part === 'ANSWER') {
          if (part === 'ANSWER' && document.querySelector('.acidTube')?.dataset.expression === 'answering') {
            signal('answering')
            if (document.querySelector('.head .screen [aria-label*="Astra replying"]')) {
              signal('replylit')
            }
          }
          const source = document.querySelector('.memorySource')?.textContent
          if (source) document.documentElement.dataset[part.toLowerCase()] = source
        }
      }).observe(document, {subtree:true, childList:true, characterData:true, attributeFilter:["data-expression"]})
      window.cancelOnce = true
      let parts = [], bytes = 0, at = 0, target
      window.webkit = {messageHandlers:{
        acidJam:{postMessage: window.jam},
        acidFiles:{async postMessage(text) {
          const m = JSON.parse(text)
          switch (m.kind) {
            case 'dirty': window.dirty = m.dirty; break
            case 'copyTiming': window.timing = JSON.parse(m.text); signal('timing'); break
            case 'open':
              at = 0
              return JSON.stringify({id:1, size:input.length, name:'Repertoire.history.json'})
            case 'read': {
              const data = input.slice(at, at + 768*1024)
              at += data.length
              return JSON.stringify({data:btoa(data), done:at === input.length})
            }
            case 'save':
              if (window.cancelOnce) { window.cancelOnce = false; signal('cancelled'); break }
              target = m; parts = []; bytes = 0
              return '{"id":2}'
            case 'write': {
              const raw = atob(m.data)
              parts.push(raw)
              bytes += raw.length
              const done = bytes === target.size
              if (done) {
                saved.push({name:target.name, raw:parts.join('')})
                signal('saved' + saved.length)
              }
              return JSON.stringify({saved:done})
            }
            default: throw Error('Unexpected file request: ' + m.kind)
          }
          return '{}'
        }}
      }}
    """)
    page.goto((dist / 'ACID-PAL-Chain.html').as_uri())
    expect(page.locator('.track strong')).to_contain_text('Countercurrent', timeout=20000)
    if fixture:
        data = (Path(fixture) / 'Repertoire.history.json').read_bytes()
        page.evaluate('s => {window.input=s}', data.decode('latin1'))
        tap('review', 'history', 'momentImport')
        expect(button('momentSet')).to_have_text('REPERTOIRE · 4')
        tap('momentRecall', 'history', 'perform')
    at_rest = landmarks()
    if os.environ.get('ACID_PAL_STEPWISE'):
        tap('small', 'record', 'liveEvolve', 'midiDirect', 'midiSpace', 'midiMemory',
            'midiDevelop', 'midiKeys')
    else:
        tap('small', 'jamKeys')
        expect(button('midiKeys')).to_have_attribute('aria-pressed', 'true', timeout=20000)
    expect(page.locator('.output .state')).to_have_text('RECORDING')
    expect(page.locator('.head .screen [aria-label*="Keys ready"]')).to_be_visible(timeout=15000)
    assert landmarks() == at_rest, 'The native controls moved when starting a jam'
    if fixture:
        for part, bar in [('CALL', 9), ('ANSWER', 49)]:
            expect(page.locator('html')).to_have_attribute(
                'data-' + part.lower(), f'SAVED · BAR {bar:02}', timeout=35000)
        assert (5, 1, 9) in changes and (6, 2, 49) in changes
        if page.locator('.acidTube canvas').count():
            expect(page.locator('html')).to_have_attribute('data-answering', '1')
            expect(page.locator('html')).to_have_attribute('data-replylit', '1')
        # The full repertoire, live inputs and mixer must fit beside the sequencer.
        original = page.viewport_size
        page.set_viewport_size({'width': 1854, 'height': 998})
        expect(button('stop')).to_be_in_viewport(ratio=1)
        expect(button('timing')).to_be_in_viewport(ratio=1)
        expect(button('playerSolo')).to_be_in_viewport(ratio=1)
        assert page.evaluate('''() => {
            const root = document.documentElement
            const mix = document.querySelector('.mixPanel').getBoundingClientRect()
            const rails = document.querySelector('.rails').getBoundingClientRect()
            return root.scrollWidth <= innerWidth && root.scrollHeight <= innerHeight &&
                mix.right <= rails.left
        }'''), 'Wide jam should fit in one viewport'
        page.screenshot(path=dist / 'native-repertoire.png', timeout=8000)
        page.set_viewport_size(original)
    page.locator('.mixTitle .stripTitle').last.click()
    page.keyboard.down('g')
    expect(page.locator('.midiNote')).to_have_text('YOU · G2')
    page.keyboard.up('g')
    expect(page.locator('.midiNote')).to_have_text('YOU · —')
    button('playerSolo').evaluate('el => el.click()')
    expect(button('playerSolo')).to_have_attribute('aria-pressed', 'true')
    tap('playerSolo')
    expect(button('playerSolo')).to_have_attribute('aria-pressed', 'false')
    if not fixture:
        expect(page.locator('.railTitle.second .signal')).to_contain_text('BAR 03 /', timeout=15000)
    tap('stop')
    expect(button('save')).to_be_enabled(timeout=15000)
    assert landmarks() == at_rest, 'The native controls moved on stop'
    tap('save')
    expect(page.locator('html')).to_have_attribute('data-cancelled', '1')
    assert page.evaluate('dirty && !saved.length')
    tap('save')
    expect(page.locator('html')).to_have_attribute('data-saved1', '1')
    take = json.loads(page.evaluate('saved[0].raw').encode('latin1'))
    events = [(e['status'], e['pitch']) for e in take['monitor'] if e['status']]
    assert events == [(144, 43), (128, 43)], events
    assert take['rate'] == 44100
    tap('large', 'replay')
    expect(page.locator('.output .state')).to_have_text('REPLAY')
    assert landmarks() == at_rest, 'The native controls moved on replay'
    tap('stop')
    expect(button('replay')).to_be_enabled(timeout=15000)
    page.evaluate("window.dispatchEvent(new Event('acid-copy-timing'))")
    expect(page.locator('html')).to_have_attribute('data-timing', '1')
    passes = page.evaluate('timing.passes')
    assert [(p['mode'], p['sample_rate'], p['min_block_frames'], p['max_block_frames'])
            for p in passes] == [('record', 44100, 256, 256), ('replay', 44100, 512, 512)], passes
    assert sent.count('close') == 2 and 'midiMode' in sent and 'mix' in sent, sent
    print('WebKit and offline Rust at 44.1 kHz, record 256, keys, mix, cancel, save, replay 512, timing verified.',
          'Four-slot CALL and ANSWER verified.' if fixture else '', flush=True)
    tap('edit')
    while not button('bar1').count():
        tap('back')
    tap('bar1', 'inPoint', 'outPoint', 'momentSave', 'momentListen')
    expect(button('momentSwap')).to_be_enabled(timeout=30000)
    tap('momentSwap')
    expect(button('momentSwap')).to_have_text('HEAR A')
    tap('momentListen', 'loopZip')
    expect(page.locator('html')).to_have_attribute('data-saved2', '1', timeout=60000)
    assert page.evaluate("saved[1].name.endsWith('.zip') && saved[1].raw.startsWith('PK')")
    assert not errors, errors
    print('Single favourite backing/take A/B and loop ZIP verified in WebKit.')


with subprocess.Popen(cmd, cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as host:
    # Wait for the release build before starting the UI watchdog.
    assert any(line.startswith("running 1 test") for line in host.stdout)
    with sync_playwright() as pw:
        browser = pw.webkit.launch(executable_path=pw.webkit.executable_path)
        page = browser.new_page(viewport={'width': 1280, 'height': 860})
        page.set_default_timeout(12000)
        try:
            check()
        except Exception:
            print('Errors', errors, 'Commands', sent[-10:])
            print(page.locator('body').inner_text()[:2000])
            raise
        finally:
            browser.close()
            host.stdin.close()
    assert host.wait(timeout=15) == 0
