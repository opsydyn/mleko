"""Operate Timeline and Routing from the hardware, numeric fields and score."""
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Conductor.html').read_bytes()
score = (root / 'Conductor.mleko').read_text()
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(), requests=[], errors=[])

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    page = browser.new_page(offline=True, viewport=dict(width=1512, height=982),
                            reduced_motion='reduce')
    page.set_default_timeout(18000)
    page.on('pageerror', lambda e: report['errors'].append(str(e.stack or e)))
    page.on('request', lambda r: report['requests'].append(r.url[:100]))
    page.set_content(player.decode())
    js = page.evaluate
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    code = page.locator('#ce-code')

    def key(name):
        return page.locator(f'[data-studio-key="{name}"] button')

    def dial(name):
        return page.locator(f'[data-dial="{name}"] [role=slider]')

    def knobs(name):
        return page.locator(f'#ce-routing [data-route-dial="{name}"] [role=slider]')

    def signals(name):
        return page.locator(f'#ce-routing [data-route-signal="{name}"] button')

    def draft(text):
        expect(code).to_have_value(text)
        expect(page.locator('#ce-apply')).to_be_enabled()
        assert js('mleko.source') == score

    page.click('#edit')
    key('lane-pull').press('Space')
    expect(key('lane-pull')).to_have_attribute('aria-pressed', 'true')
    expect(key('lane-mix')).to_have_attribute('aria-pressed', 'false')
    key('key-next').click()
    expect(dial('beat')).to_have_attribute('aria-valuenow', '4')
    draft(score)
    dial('beat').press('ArrowUp')
    timed = score.replace('at(4beat, mix: 0.2', 'at(4.25beat, mix: 0.2')
    draft(timed)
    key('lane-mix').press('Enter')
    dial('mix').press('ArrowUp')
    timeline = timed.replace('at(4.25beat, mix: 0.2', 'at(4.25beat, mix: 0.22')
    draft(timeline)
    expect(page.locator('#ce-mix')).to_have_value('0.22')
    page.click('#ce-undo')
    draft(timed)
    expect(dial('mix')).to_have_attribute('aria-valuenow', '0.2')
    page.click('#ce-redo')
    draft(timeline)

    page.click('.ce-tabs [data-view="routing"]')
    counts = {'trim': 2, 'speed': 3, 'depth': 2, 'delay': 2, 'send': 2}
    for name, count in counts.items():
        expect(knobs(name)).to_have_count(count)
    expect(signals('hit')).to_have_count(4)
    report['knobs'] = counts

    # Changing the length of the trim token moves every subsequent field.
    # A fresh form must still address the right deck, route and token.
    knobs('trim').first.press('ArrowDown')
    trimmed = timeline.replace('ink: ice, trim: 0.92', 'ink: ice, trim: 0.9')
    draft(trimmed)
    expect(page.locator('#ce-routing input[data-route-param="trim"]').first).to_have_value('0.9')
    speed = page.locator('#ce-pace-1-speed')
    speed.fill('1.08')
    speed.press('Tab')
    paced = trimmed.replace('pace(6beat, speed: 1.04)', 'pace(6beat, speed: 1.08)')
    draft(paced)
    expect(knobs('speed').nth(1)).to_have_attribute('aria-valuenow', '1.08')
    signals('hit').first.press('Enter')
    switched = paced.replace('duck(dusk, by: dawn.bass', 'duck(dusk, by: dawn.hit')
    draft(switched)
    expect(signals('hit').first).to_have_attribute('aria-pressed', 'true')
    page.click('#ce-undo')
    draft(paced)
    expect(signals('bass').first).to_have_attribute('aria-pressed', 'true')
    page.click('#ce-redo')
    draft(switched)
    knobs('depth').first.press('ArrowUp')
    knobs('delay').first.press('ArrowUp')
    knobs('send').last.press('ArrowDown')
    mixed = switched.replace('dawn.hit, depth: 0.42', 'dawn.hit, depth: 0.44').replace(
        'dusk.hit, delay: 0.75beat', 'dusk.hit, delay: 0.875beat').replace(
        'dawn.air, delay: 0.5beat, send: 0.32', 'dawn.air, delay: 0.5beat, send: 0.3')
    draft(mixed)

    # Source edits can remove entire rows. Reuse the first bank for the
    # remaining duck, then restore all four routes and re-enter the tab.
    smaller = mixed.replace('    duck(dusk, by: dawn.hit, depth: 0.44)\n', '')
    code.fill(smaller)
    expect(signals('hit')).to_have_count(3)
    expect(knobs('depth').first).to_have_attribute('aria-valuenow', '0.28')
    signals('air').first.click()
    draft(smaller.replace('duck(dawn, by: dusk.bass', 'duck(dawn, by: dusk.air'))
    page.click('#ce-undo')
    draft(smaller)
    page.click('#ce-undo')
    draft(mixed)
    page.click('.ce-tabs [data-view="timeline"]')
    expect(dial('beat')).to_have_attribute('aria-valuenow', '4.25')
    expect(dial('mix')).to_have_attribute('aria-valuenow', '0.22')
    page.click('.ce-tabs [data-view="routing"]')
    expect(signals('hit')).to_have_count(4)
    expect(signals('hit').first).to_have_attribute('aria-pressed', 'true')
    expect(knobs('depth').first).to_have_attribute('aria-valuenow', '0.44')
    page.click('#ce-apply')
    expect(page.locator('#studio')).to_be_hidden()
    assert js('mleko.source') == mixed
    report['scoreSHA256'] = hashlib.sha256(mixed.encode()).hexdigest()
    report['key'] = js('mleko.plan.keys[1]')
    report['routes'] = js('mleko.plan.routes')
    assert report['key'] == dict(beat=4.25, mix=.22, pull=.24, scatter=.34)
    assert js('mleko.plan.decks[0].trim===.9 && mleko.plan.pace[1].speed===1.08')
    assert dict(kind='duck',target=1,by=0,signal='hit',depth=.44) in report['routes']
    assert dict(kind='echo',target=0,by=1,signal='hit',delay=.875,send=.4) in report['routes']
    assert dict(kind='echo',target=1,by=0,signal='air',delay=.5,send=.3) in report['routes']
    assert not report['errors'] and not report['requests'], report

out = root / 'evidence/conductor-routing.json'
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report,allow_nan=False))
