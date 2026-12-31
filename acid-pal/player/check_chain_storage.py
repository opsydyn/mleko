"""Verify two concurrent tabs and denied local storage."""
import json
import os
from pathlib import Path
import shutil
import tempfile

from playwright.sync_api import expect, sync_playwright

dist = Path(os.environ.get('ACID_PAL_DIST', Path(__file__).parent / 'dist')).resolve()
url = 'https://localhost/ACID-PAL-Chain.html'


def open_page(context):
    page = context.new_page()
    page.route('**/*', lambda route: route.fulfill(path=dist/'ACID-PAL-Chain.html', content_type='text/html')
               if route.request.url == url else route.abort())
    page.goto(url)
    page.locator('.key.edit button').click(timeout=45000)
    expect(page.locator('.song button')).to_be_enabled(timeout=45000)
    return page


def change(page, direction):
    for key in ['song', 'span5', direction]:
        page.locator('.'+key+' button').click()


def status(page):
    return page.locator('.projectRow .stripTitle')


with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                 args=['--mute-audio', '--disable-gpu'])
    try:
        context = browser.new_context(accept_downloads=True)
        a = open_page(context)
        b = open_page(context)
        expect(status(a)).to_have_text('LOCAL')
        expect(status(b)).to_have_text('LOCAL')
        change(a, 'later')
        expect(status(a)).to_have_text('AUTO SAVED', timeout=20000)
        change(b, 'earlier')
        expect(status(b)).to_have_text('SAVE TO FILE', timeout=20000)
        expect(b.locator('[role=status]').last).to_contain_text('another tab')
        c = open_page(context)
        c.locator('.recover button').click()
        expect(c.locator('.span9 button')).to_have_text('09 BUILD')
        print('Stale tab could not overwrite a newer session.')
        context.close()
        restricted = browser.new_context(accept_downloads=True)
        restricted.add_init_script("Object.defineProperty(window,'indexedDB',{get(){throw Error('disabled')}})")
        page = open_page(restricted)
        expect(status(page)).to_have_text('SAVE TO FILE')
        change(page, 'earlier')
        expect(status(page)).to_have_text('SAVE TO FILE')
        with page.expect_download(timeout=30000) as event:
            page.locator('.project button').click()
        path = Path(work)/'session.json'
        event.value.save_as(path)
        doc = json.loads(path.read_text())
        assert json.loads(doc['score'])['sections'][0]['name'] == 'Build'
        print('File saving also works with IndexedDB disabled.')
    finally:
        browser.close()
