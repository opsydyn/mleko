"""Exercise the actual offline page, Rust worklet and WAV/MIDI export worker."""
import json
import os
from pathlib import Path
import shutil
import tempfile
from playwright.sync_api import expect, sync_playwright
from check_chain_pack import check

dist = Path(os.environ.get('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()
webkit = os.environ.get('ACID_TEST_WEBKIT') == '1'
engine = 'webkit' if webkit else 'chromium'
origin = 'https://localhost/ACID-PAL-Chain.html'
errors = []


def serve(route):
    if route.request.url == origin:
        route.fulfill(path=dist/'ACID-PAL-Chain.html', content_type='text/html')
    elif route.request.url.startswith('blob:https://localhost/'):
        # WebKit exposes the in-memory worker scripts to Playwright routing.
        route.continue_()
    else:
        errors.append(route.request.url)
        route.abort()


def button(name):
    return page.locator('.'+name+' button')


def tap(name):
    button(name).click()


def save(name, path):
    print('Downloading', path.name, flush=True)
    with page.expect_download(timeout=60000) as transfer:
        tap(name)
    transfer.value.save_as(path)
    assert path.stat().st_size > 0
    return path


def load(path):
    with page.expect_file_chooser() as picker:
        tap('open')
    picker.value.set_files(path)


with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
    work = Path(work)
    browser = (pw.webkit.launch(executable_path=pw.webkit.executable_path) if webkit else
               pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                  args=['--mute-audio','--disable-gpu']))
    page = browser.new_page(viewport={'width':1180,'height':958},accept_downloads=True)
    page.set_default_timeout(10000)
    page.route('**/*',serve)
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.add_init_script("""
        window.logs=[]
        window.launches=[]
        window.AudioContext=class extends AudioContext {
          constructor(options){
            super(options)
            window.logs.push({frames:Math.round(48000*options.latencyHint),rate:this.sampleRate,
                base:Math.round(48000*this.baseLatency)})
            window.testAudio=this
          }
          close(){
            window.logs.at(-1).end=this.playbackStats?.underrunEvents ?? null
            return super.close()
          }
        }
        const original=MessagePort.prototype.postMessage
        MessagePort.prototype.postMessage=function(message,...args){
          if(message==='start' && window.testAudio) {
              window.logs.at(-1).start=window.testAudio.playbackStats?.underrunEvents ?? null
              this.addEventListener('message',({data})=>{
                  if(data?.ack) window.launches.push(data)
              })
          }
          return original.call(this,message,...args)
        }
    """)
    try:
        # A simulated HTTPS origin can load a blob worklet even when the
        # downloaded file cannot. Exercise the unmodified file in a fresh tab.
        local = browser.new_page(accept_downloads=True)
        local.on('pageerror', lambda e: errors.append(str(e)))
        local.goto((dist/'ACID-PAL-Chain.html').as_uri())
        local.locator('.key.edit button').click(timeout=45000)
        local.locator('.key.play button').click()
        expect(local.locator('.output .state')).to_have_text('PLAYING', timeout=15000)
        expect(local.locator('.output')).to_contain_text('FR  /  XR')
        local.locator('.key.stop button').click()
        with local.expect_download() as job:
            local.locator('.key.timing button').click()
        job.value.save_as(dist/f'{engine}-file-timing.json')
        entry, = json.loads((dist/f'{engine}-file-timing.json').read_bytes())['passes']
        assert entry['mode'] == 'play' and entry['blocks'] > 0 and entry['rendered_frames'] > 0, entry
        local.close()
        print('Local file played through the worklet and exported timing.', flush=True)

        page.goto(origin)
        page.locator('.key.edit button').click(timeout=45000)
        expect(button('play')).to_be_enabled(timeout=30000)
        expect(button('timing')).to_be_disabled()
        expect(page.get_by_role('slider')).to_have_count(5)
        expect(page.locator('.padRail button')).to_have_count(16)
        expect(page.locator('.barRail button')).to_have_count(16)
        status = page.locator('[role=status]').last
        pattern = page.locator('.pat strong')
        signal = page.locator('.railTitle .signal').first
        expect(pattern).to_have_text('13')
        for w,h in [(390,850),(820,850),(1180,958)]:
            page.set_viewport_size({'width':w,'height':h})
            page.wait_for_timeout(200)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.screenshot(path=dist/f'{engine}-{w}.png',full_page=True)
        tap('forward')
        expect(button('bar17')).to_be_visible()
        tap('back')
        tap('copy')
        expect(pattern).to_have_text('20')
        tap('step4')
        tap('raise')
        expect(button('step4')).to_have_text('D♯2')
        tap('assign')
        expect(button('bar1')).to_have_text('20')
        tap('undo')
        expect(button('bar1')).to_have_text('13')
        tap('redo')
        tap('insert')
        expect(button('bar2')).to_have_text('20')
        tap('remove')
        tap('vary')
        expect(status).to_contain_text('seed 303')
        tap('undo')
        original = json.loads(save('score',work/'edited.json').read_text())
        assert original['patterns'][19]['steps'][3]['note']['pitch']==39
        assert original['patterns'][12]['steps'][3]['note']['pitch']==38
        assert original['performance'][0]['pattern']==20 and len(original['performance'])==36
        (work/'invalid.json').write_text('{}')
        load(work/'invalid.json')
        expect(status).to_contain_text('invalid')
        expect(button('bar1')).to_have_text('20')
        load(work/'edited.json')
        expect(page.locator('.track strong')).to_have_text('edited')
        tap('solo')
        tap('double')
        tap('faster')
        tap('more')
        tap('square')
        two = json.loads(save('score',work/'two.json').read_text())
        assert (len(two['performance']),two['bpm'],two['swing'],two['patch']['wave'])==(2,145,53,'square')
        check(save('pack',dist/f'{engine}-score.zip'))
        print('Bank, copy, note, order, undo/redo, file recovery, short DAW pack and responsive layouts passed.')
        tap('demo')
        expect(pattern).to_have_text('13')
        tap('small')
        page.get_by_role('slider', name='Decay').press('ArrowUp')
        page.keyboard.press('r')
        expect(page.locator('.state')).to_have_text('RECORDING',timeout=15000)
        expect(button('timing')).to_be_disabled()
        expect(status).to_contain_text('Tap a pattern',timeout=15000)
        page.keyboard.press('4')
        expect(signal).to_contain_text('FILL 04')
        expect(button('assign')).to_be_disabled()
        expect(pattern).to_have_text('04',timeout=11000)
        page.get_by_role('slider',name='Resonance').press('ArrowDown')
        tap('latch')
        tap('pad10')
        expect(signal).to_contain_text('LATCH 10')
        expect(signal).to_contain_text('LATCHED 10',timeout=11000)
        expect(pattern).to_have_text('10')
        page.screenshot(path=dist/f'{engine}-live.png',full_page=True)
        tap('return')
        expect(signal).to_contain_text('ON CHAIN',timeout=11000)
        tap('reset')
        expect(page.locator('.manual')).to_have_count(0)
        page.keyboard.press('Escape')
        expect(button('save')).to_be_enabled(timeout=12000)
        path = save('save',dist/f'{engine}.take.json')
        doc = json.loads(path.read_text())
        assert doc['format']=='acid-pal/studio-take/1' and doc['stop_frame']>0
        played = [bar['pattern'] for bar in doc['score']['performance']]
        # A slow browser may take several bars to dispatch a click. Check
        # the actual accepted downbeats and the whole order, including
        # the return from the latch and all untouched bars after Stop.
        launches = page.evaluate('window.launches')
        print('Accepted cue positions', launches)
        assert [a['pending'] for a in launches]==[4, 64+10, -1] and all(a['ok'] for a in launches)
        fill, latch, resume = [a['bar'] for a in launches]
        assert 0 < fill < latch < resume < len(played)
        source = Path(__file__).resolve().parents[1]/'compositions/ap-001/pressure-evolution.json'
        expected = [bar['pattern'] for bar in json.loads(source.read_text())['performance']]
        # One-based bar at acknowledgement = zero-based next bar.
        expected[fill] = 4
        expected[latch:resume] = [10] * (resume-latch)
        assert played==expected, (played, expected)
        assert doc['moves'][0]['frame']==0 and doc['moves'][0]['index']==3,doc['moves']
        assert any(m['index']==1 and m['value'] is not None for m in doc['moves'])
        check(save('pack',dist/f'{engine}-take.zip'))
        tap('clear')
        expect(button('clear')).to_have_text('CLEAR A?')
        expect(button('cancelClear')).to_be_visible()
        tap('clear')
        expect(button('replay')).to_be_disabled()
        # The take is now in local History. Replacing that archive needs confirmation.
        tap('open')
        expect(button('open')).to_have_text('SURE?')
        load(path)
        expect(button('replay')).to_be_enabled()
        tap('large')
        page.keyboard.press('t')
        expect(page.locator('.state')).to_have_text('REPLAY',timeout=15000)
        expect(page.locator('.state')).to_have_text('READY',timeout=35000)
        page.wait_for_timeout(450)
        logs=page.evaluate('window.logs')
        assert [l['frames'] for l in logs]==[256,512]
        print('Audio contexts',logs)
        report = json.loads(save('timing',dist/f'{engine}-timing.json').read_text())
        assert report['format']=='acid-pal/browser-timing/1'
        passes = report['passes']
        assert [p['mode'] for p in passes]==['record','replay']
        for p, ctx in zip(passes,logs):
            assert p['sample_rate']==ctx['rate']==48000
            assert p['requested_frames']==ctx['frames']
            assert p['rendered_frames']==doc['stop_frame']+240
            assert 0 < p['min_block_frames'] <= p['max_block_frames']
            assert (p['blocks']-1)*p['min_block_frames'] < p['rendered_frames'] <= p['blocks']*p['max_block_frames']
            before, after = p['underruns_before_start'], p['underruns_at_finish']
            assert before==ctx['start']
            missing = before is None or after is None or after<before
            assert p['underruns_during_pass']==(None if missing else after-before)
        print('Timing report',passes)
        # Clearing an imported take must leave its performed order editable.
        tap('clear')
        tap('clear')
        tap('copy')
        restored = json.loads(save('score',work/'restored.json').read_text())
        assert restored['performance']==doc['score']['performance']
        assert len(restored['patterns'])==len(doc['score']['patterns'])+1
        # Save Score above does not export the archived performance.
        tap('example')
        expect(button('example')).to_have_text('SURE?')
        tap('example')
        expect(page.locator('.track strong')).to_have_text('Pressure Chain')
        expect(button('replay')).to_be_enabled()
        expect(button('assign')).to_be_disabled()
        if os.environ.get('ACID_TEST_FULL_TAKE')=='1':
            # Exercise the actual first-listen path in the shipped file.
            tap('replay')
            expect(page.locator('.state')).to_have_text('REPLAY',timeout=15000)
            expect(pattern).to_have_text('10',timeout=18000)
            expect(button('return')).to_be_disabled()
            page.screenshot(path=dist/f'{engine}-demo.png',full_page=True)
            expect(page.locator('.state')).to_have_text('READY',timeout=55000)
            timing = json.loads(save('timing',dist/f'{engine}-timing.json').read_text())
            assert timing['passes'][:2]==passes
            last = timing['passes'][-1]
            assert last['mode']=='replay' and last['rendered_frames']==1920000
            assert last['sample_rate']==48000 and last['requested_frames']==512
            print('Full demo', last)
            exported = save('pack',work/'first-listen.zip')
            assert exported.read_bytes()==(dist/'Pressure-Chain.zip').read_bytes()
            print('Take 01 replayed all 40 seconds and exported the identical ZIP.')
        if os.environ.get('ACID_TEST_LOOPS')=='1':
            # Take 01 is still attached. Its performed order drives loop export.
            tap('bar5')
            page.keyboard.press('i')
            tap('bar12')
            page.keyboard.press('o')
            expect(button('ramp')).to_be_disabled()
            expect(page.locator('.bar.marked')).to_have_count(8)
            printed = save('loopZip',work/'printed.zip')
            assert printed.read_bytes()==(dist/'Pressure-Chain-05-12.zip').read_bytes()
            load(dist/'Pressure-Ramp.json')
            expect(page.locator('.track strong')).to_have_text('Pressure-Ramp')
            expect(button('inPoint')).to_have_text('IN 01')
            expect(button('outPoint')).to_have_text('OUT 08')
            expect(button('write')).to_be_disabled()
            tap('bar2')
            tap('inPoint')
            tap('bar5')
            tap('outPoint')
            page.get_by_role('slider',name='Cutoff').press('ArrowUp')
            tap('write')
            expect(button('write')).to_be_disabled()
            expect(page.locator('.manual')).to_have_count(0)
            page.get_by_role('slider',name='Decay').press('End')
            expect(button('lane')).to_have_text('DECAY')
            tap('ramp')
            expect(status).to_contain_text('Ramped')
            tap('undo')
            tap('redo')
            changed = json.loads(save('score',work/'automated.json').read_text())
            original = json.loads((dist/'Pressure-Ramp.json').read_text())
            assert changed['patterns']==original['patterns']
            a, b = original['performance'],changed['performance']
            assert a[4]['cutoff_hz'] != b[4]['cutoff_hz']
            assert b[4]['decay_ms']==1500
            assert a[:2]==b[:2] and a[5:]==b[5:]
            assert a[2]['decay_ms'] != b[2]['decay_ms']
            check(save('loopZip',dist/f'{engine}-loop.zip'))
            # A slow screenshot or a transport round trip can span a bar.
            # Capture transitions as they are presented, including during
            # the screenshot, and require a complete ordered revolution.
            page.evaluate("""
                window.barTrace = []
                window.observeBars = new MutationObserver(() => {
                    if (document.querySelector('.state')?.textContent !== 'LOOP') return
                    const bar = [2,3,4,5].find(i =>
                        document.querySelector('.bar'+i+' button')?.getAttribute('aria-pressed')==='true')
                    if (bar && barTrace.at(-1)?.[0] !== bar)
                        barTrace.push([bar, testAudio.currentTime])
                })
                observeBars.observe(document.querySelector('#plate'),
                  {subtree:true, childList:true, attributes:true, attributeFilter:['aria-pressed']})
            """)
            tap('listen')
            expect(page.locator('.state')).to_have_text('LOOP',timeout=30000)
            expect(button('write')).to_be_disabled()
            expect(button('record')).to_be_disabled()
            expect(page.locator('.dialBank')).to_have_attribute('inert','')
            page.screenshot(path=dist/f'{engine}-loop.png',full_page=True)
            try:
                page.wait_for_function("barTrace.map(x=>x[0]).join(',').includes('2,3,4,5,2')",
                                       timeout=20000)
            finally:
                print('Observed bar transitions', page.evaluate('observeBars.disconnect(); barTrace'))
            page.keyboard.press('Escape')
            expect(page.locator('.state')).to_have_text('READY')
            expect(button('record')).to_be_enabled()
            report=json.loads(save('timing',dist/f'{engine}-loops.json').read_text())['passes'][-1]
            assert report['mode']=='loop' and report['rendered_frames']==320000
            assert report['blocks'] is None and report['context_frames']>=319000
            tap('all')
            expect(page.locator('.bar.marked')).to_have_count(0)
            tap('listen')
            tap('stop')
            expect(button('record')).to_be_enabled()
            print('Looped across the splice, stopped, downloaded timing and cancelled a second pass.',report)
        assert not errors, errors
        print(engine,browser.version,'AudioWorklet, bar launches, take save, reload, export, replay passed.')
    finally:
        print('Errors',errors)
        if page.locator('#plate').count():
            print('Last status',page.locator('.hint').inner_text())
        browser.close()
