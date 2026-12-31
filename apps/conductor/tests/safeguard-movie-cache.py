"""Use real OPFS and Web Locks in two offline documents. No device or codec required."""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
URL = 'https://movie-cache.test/'
SCRIPTS = '\n'.join((ROOT / 'src' / name).read_text().replace('export ', '')
                    for name in ('carbon-movie.mjs', 'carbon-matroska.mjs'))


with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    context = browser.new_context(offline=True)
    context.route(URL, lambda route: route.fulfill(content_type='text/html', body='<!doctype html>'))
    owner, cleaner = context.new_page(), context.new_page()
    for tab in (owner, cleaner):
        tab.goto(URL)
        tab.add_script_tag(content=SCRIPTS)
    assert cleaner.evaluate('cleanCinemaCache()') == 0
    assert owner.evaluate("""async () => {
        window.out = await openCinemaOutput(false);
        window.mux = await createCarbonMatroska({
            live:true, codec:'vp9', sampleRate:48000, write:out.write, patch:out.patch
        });
        return out.mode;
    }""") == 'opfs'
    assert cleaner.evaluate('cleanCinemaCache()') == 0
    size = owner.evaluate("""async () => {
        const point = {us:0, sample:0, duration:16667};
        const score = 'score "Private comment" {}';
        await mux.add(0, true, Uint8Array.of(7,8,9), new Uint8Array(4800), point);
        const audience = await mux.finish({frames:800, clock:{count:1, at:()=>point}, score});
        window.archive = await out.finish();
        window.clean = audience(archive.blob);
        if (!(await archive.blob.text()).includes(score) ||
            (await clean.text()).includes(score)) throw Error('Wrong movie edition');
        return archive.bytes;
    }""")
    assert size > 4800
    assert cleaner.evaluate('cleanCinemaCache()') == 0
    assert owner.evaluate('clean.arrayBuffer().then(b => b.byteLength === clean.size)')
    owner.close()
    cleaner.wait_for_function("""async () => {
        const locks = await navigator.locks.query();
        return !locks.held.some(r => r.name.startsWith('mleko-cinema/'));
    }""", timeout=5000)
    assert cleaner.evaluate('cleanCinemaCache()') == size
    assert cleaner.evaluate('cleanCinemaCache()') == 0
    print(f'Chromium {browser.version} · live writer and sealed movie retained · '
          f'{size} abandoned bytes reclaimed after owner closed')
