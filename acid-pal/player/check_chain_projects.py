"""End-to-end tests for human review and local project recovery."""
import json
from pathlib import Path


def check_review(page, button, tap, save, load, tmp, dist, expect):
    packet = Path(__file__).resolve().parents[1]/'compositions/ap-001/pressure.review.json'
    score = dist/'Pressure-Sections.json'
    base = json.loads(score.read_text())
    tap('song')
    tap('agent')
    expect(page.locator('.reviewNote')).to_contain_text('codex')
    expect(button('approve')).to_be_disabled()
    expect(button('vary')).to_be_disabled()
    tap('reject')
    assert json.loads(save('score', tmp/'rejected.json').read_text()) == base
    load('loadReview', packet)
    expect(button('reviewPlay')).to_be_enabled()
    tap('reviewPlay')
    expect(button('sideB')).to_be_enabled(timeout=90000)
    page.wait_for_timeout(500)
    tap('sideB')
    expect(button('span9')).to_have_text('09 BREAK')
    page.wait_for_timeout(600)
    tap('stop')
    expect(button('approve')).to_be_enabled()
    tap('approve')
    approved = json.loads(save('score', tmp/'approved.json').read_text())
    assert approved['revision'] == base['revision']+1
    assert approved['patterns'] == base['patterns']
    assert approved['sections'][2]['name'] == 'Break'
    load('loadReview', packet)
    expect(page.locator('[role=status]').last).to_contain_text('review base')
    tap('undo')
    assert json.loads(save('score', tmp/'undo.json').read_text()) == base
    print('Preview, reject, timed A/B, approval, stale packet rejection and undo passed.', flush=True)


def check_projects(page, button, tap, save, load, tmp, dist, expect):
    tap('song')
    tap('span5')
    tap('captureAll')
    tap('later')
    status = page.locator('[role=status]').last
    label = page.locator('.projectRow .stripTitle')
    expect(label).to_have_text('AUTO SAVED')
    original = save('project', tmp/'one.project.json')
    expected = json.loads(original.read_text())
    assert expected['phrase'] and expected['first'] == 9
    # Corrupted imported data must not change the open song or clipboard.
    bad = tmp/'bad.json'
    bad.write_text(json.dumps(dict(expected, last=800)))
    load('open', bad)
    expect(status).to_contain_text('Invalid project')
    assert json.loads(save('project', tmp/'unchanged.json').read_text()) == expected
    tap('later')
    expect(button('span13')).to_have_text('13 BUILD')
    expect(label).to_have_text('AUTO SAVED')
    page.reload()
    page.locator('.key.edit button').click(timeout=45000)
    expect(button('recover')).to_be_enabled(timeout=40000)
    tap('recover')
    expect(button('span13')).to_have_text('13 BUILD')
    expect(button('paste')).to_be_enabled()
    save('project', tmp/'two.project.json')
    page.evaluate("""() => new Promise((ok,fail)=>{
      const req=indexedDB.open('acid-pal-chain')
      req.onsuccess=()=>{
        const tx=req.result.transaction('snapshots','readwrite')
        tx.objectStore('snapshots').put(new Uint8Array([0]),'current')
        tx.oncomplete=()=>{req.result.close();ok()}
        tx.onabort=fail
      }
    })""")
    page.reload()
    page.locator('.key.edit button').click(timeout=45000)
    expect(button('recover')).to_be_enabled(timeout=40000)
    tap('recover')
    expect(status).to_contain_text('previous session')
    assert json.loads(save('project', tmp/'fallback.json').read_text()) == expected
    tap('example')
    tap('sideB')
    doc = save('project', tmp/'pair.project.json')
    pair = json.loads(doc.read_text())
    assert pair['take'] and pair['alternate'] and pair['sideB']
    tap('song')
    load('open', doc)
    expect(button('sideA')).to_be_enabled()
    assert json.loads(save('project', tmp/'pair2.project.json').read_text()) == pair
    tap('sideA')
    tap('song')
    load('open', original)
    expect(button('span9')).to_have_text('09 BUILD')
    assert json.loads(save('project', tmp/'roundtrip.project.json').read_text()) == expected
    print('Project round trips, reload, malformed file and damaged autosave fallback passed.', flush=True)
