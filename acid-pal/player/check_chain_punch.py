"""Verify capture, export and synchronized audition on the offline page."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from playwright.sync_api import expect, sync_playwright
from check_chain_pack import check, cli

dist = Path(os.environ.get('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()
webkit = os.environ.get('ACID_TEST_WEBKIT') == '1'
engine = 'webkit' if webkit else 'chromium'
origin = 'https://localhost/ACID-PAL-Chain.html'


def button(name):
    return page.locator('.'+name+' button')


def tap(name):
    button(name).click()


def save(name, path):
    with page.expect_download(timeout=60000) as event:
        tap(name)
    event.value.save_as(path)
    return path


def compare_points(path, captured, first, last):
    doc = json.loads(captured.read_text())
    target = tmp / ('native-'+path.name)
    subprocess.run([cli, 'take-score', captured, target, '--expect', str(doc['score']['revision']),
                    '--first', str(first), '--last', str(last)], check=True)
    assert target.read_bytes().strip() == path.read_bytes().strip()


def compare_clock():
    """Run separately from functional tests and builds on a quiet host."""
    for period in (512, 256):
        page.evaluate('window.firstContext=null; starts.length=ramps.length=0')
        tap('large' if period==512 else 'small')
        tap('listen')
        expect(state).to_have_text('LOOP',timeout=45000)
        starts = page.evaluate('starts')
        assert len(starts)==2 and starts[0]==starts[1] and starts[0][1:]==[True,640000,True]
        # Switch every two bars, halfway into the first bar of each pair.
        # Both sources remain connected for at least three revolutions.
        for i in range(12):
            page.wait_for_function('t => firstContext.currentTime >= t',
                                   arg=starts[0][0]+(2*i+0.5)*80_000/48_000,timeout=14000)
            page.keyboard.press('b' if i%2 else 'a')
            expect(button('sideB' if i%2 else 'sideA')).to_have_attribute('aria-pressed','true')
        page.wait_for_function('t => firstContext.currentTime >= t',arg=starts[0][0]+40)
        assert page.evaluate('starts.length===2 && ramps.length===24')
        tap('stop')
        expect(state).to_have_text('READY')
        target=dist/f'{engine}-comparison-timing.json'
        measurement=json.loads(save('timing',target).read_text())['passes'][-1]
        assert measurement['requested_frames']==period and measurement['sample_rate']==48000
        assert measurement['blocks'] is None and measurement['rendered_frames']==640000
        assert measurement['context_frames']>=1920000
        print('Three revolutions, twelve switches, two synchronized sources',measurement)
    assert not errors, errors


with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
    tmp = Path(work)
    browser = (pw.webkit.launch(executable_path=pw.webkit.executable_path) if webkit else
               pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                  args=['--mute-audio', '--disable-gpu']))
    page = browser.new_page(viewport={'width': 1180, 'height': 1020}, accept_downloads=True)
    page.set_default_timeout(16000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def serve(route):
        url = route.request.url
        if url == origin:
            route.fulfill(path=dist/'ACID-PAL-Chain.html', content_type='text/html')
        elif url.startswith('blob:'):
            route.continue_()
        else:
            errors.append(url)
            route.abort()

    page.route('**/*', serve)
    page.add_init_script("""
      window.starts=[]; window.ramps=[];
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(at,...args) {
        window.firstContext ??= this.context
        starts.push([at,this.context===firstContext,this.buffer.length,this.loop])
        return start.call(this,at,...args)
      }
      const ramp=AudioParam.prototype.linearRampToValueAtTime
      AudioParam.prototype.linearRampToValueAtTime=function(v,t){
        ramps.push([v,t])
        return ramp.call(this,v,t)
      }
    """)
    try:
        page.goto(origin)
        page.locator('.key.edit button').click(timeout=45000)
        state = page.locator('.state')
        tap('example')
        expect(button('sideB')).to_have_text('DEMO B')
        tap('sideB')
        expect(button('inPoint')).to_have_text('IN 05')
        expect(button('outPoint')).to_have_text('OUT 12')
        expect(button('punch')).to_be_disabled()
        if os.environ.get('ACID_TEST_COMPARE')=='1':
            compare_clock()
            raise SystemExit(0)
        for width in (390, 820, 1180):
            page.set_viewport_size(dict(width=width, height=1020))
            page.wait_for_timeout(200)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=dist/f'{engine}-compare-{width}.png',full_page=True)
        printed = save('takeScore', tmp/'example.json')
        assert printed.read_bytes() == (dist/'Pressure-Punch-Score.json').read_bytes()
        compare_points(printed, dist/'Pressure-Punch.take.json', 5, 12)
        export = save('loopZip', tmp/'demo.zip')
        assert export.read_bytes() == (dist/'Pressure-Punch-05-12.zip').read_bytes()
        tap('listen')
        expect(state).to_have_text('LOOP', timeout=45000)
        page.keyboard.press('a')
        expect(button('sideA')).to_have_attribute('aria-pressed', 'true')
        tap('sideB')
        expect(button('sideB')).to_have_attribute('aria-pressed', 'true')
        starts, ramps = page.evaluate('[starts,ramps]')
        assert len(starts)==2 and starts[0]==starts[1] and starts[0][1:]==[True,640000,True], starts
        assert [r[0] for r in ramps[-4:]]==[0,1,1,0] and ramps[-1][1]==ramps[-2][1], ramps
        page.screenshot(path=dist/f'{engine}-compare.png',full_page=True)
        tap('stop')
        tap('sideA')
        tap('keep')
        tap('keep')
        expect(button('punch')).to_be_enabled()
        tap('bar1')
        tap('inPoint')
        tap('bar2')
        tap('outPoint')
        page.get_by_role('slider', name='Decay').press('End')
        page.keyboard.press('p')
        expect(state).to_have_text('PUNCH',timeout=20000)
        expect(page.locator('.channel[inert]')).to_have_count(4)
        expect(button('pad4')).to_be_disabled()
        expect(button('sideB')).to_be_disabled()
        page.screenshot(path=dist/f'{engine}-punch.png',full_page=True)
        expect(page.locator('.takeStrip .stripTitle')).to_have_text('OUT',timeout=15000)
        tap('stop')
        expect(state).to_have_text('READY',timeout=16000)
        expect(button('sideB')).to_have_attribute('aria-pressed','true')
        captured = save('save',dist/f'{engine}-punch.take.json')
        original = json.loads((dist/'Pressure-Chain.take.json').read_text())
        actual = json.loads(captured.read_text())
        assert actual['score']==original['score'] and actual['stop_frame']==original['stop_frame']
        expected = [m for m in original['moves'] if m['index']!=3 or m['frame']>=160000]
        prior = [m for m in original['moves'] if m['index']==3 and m['frame']<160000][-1]
        expected += [dict(frame=0,index=3,value=1500),dict(prior,frame=160000)]
        assert actual['moves']==sorted(expected,key=lambda m:(m['frame'],m['index']))
        compare_points(save('takeScore',tmp/'punched.json'),captured,1,2)
        check(save('loopZip',dist/f'{engine}-punch.zip'))
        tap('sideA')
        assert save('save',tmp/'a.json').read_bytes()==(dist/'Pressure-Chain.take.json').read_bytes()
        report = json.loads(save('timing',dist/f'{engine}-punch-timing.json').read_text())
        assert [p['mode'] for p in report['passes']]==['loop','punch']
        assert report['passes'][1]['rendered_frames'] >= 160000
        tap('clear')
        expect(button('clear')).to_have_text('CLEAR A+B?')
        tap('cancelClear')
        expect(button('sideA')).to_have_attribute('aria-pressed', 'true')
        expect(button('sideB')).to_be_enabled()
        tap('clear')
        tap('clear')
        expect(button('replay')).to_be_disabled()
        if not button('saveHistory').is_visible():
            tap('history')
        history = json.loads(save('saveHistory', tmp/'pair.history.json').read_bytes())
        actions = [c['request']['action'] for c in history['changes']]
        captures = [json.loads(a['document']) for a in actions if a['kind'] == 'capture']
        assert any(c['take'] == (tmp/'a.json').read_text() and c['alternate'] == captured.read_text()
                   for c in captures), 'Clearing the punched pair lost an original take'
        assert not errors, errors
        print(engine,browser.version,'A/B starts',starts,'ramps',ramps[-4:])
        print('Original retained, one lane replaced, exact hand-back, CLI score and loop checks passed.')
    finally:
        print('Page errors', errors)
        if page.locator('#plate').count():
            print('Last status',page.locator('.hint').inner_text())
        browser.close()
