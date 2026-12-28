"""Verify the monitor and movie independently in the offline, packaged player.

python3 tests/safeguard-motion.py [--player path/to/Carbon-Live.html]
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = "https://safeguard.test/motion"


def inspect_movie(path, frames, still):
    # Lossy codecs can give a static input several distinct thumbnails.
    # Bound mean absolute pixel change from the first decoded picture.
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-xerror", "-i", path, "-map", "0:v",
        "-vf", "scale=64:36:flags=area", "-pix_fmt", "gray", "-fps_mode",
        "passthrough", "-f", "rawvideo", "pipe:1"
    ])
    n = 64 * 36
    assert len(raw) == n * frames and frames >= 30, (len(raw), frames)
    images = [raw[i:i+n] for i in range(0, len(raw), n)]
    delta = max(sum(abs(a-b) for a, b in zip(images[0], image)) / n for image in images)
    assert max(images[0]) > 50
    if still:
        assert delta < 1, delta
    else:
        assert delta > 2 and len(set(images)) > frames / 2, delta
    return dict(frames=frames, distinct=len(set(images)), maxMeanDelta=round(delta, 3))


def check(browser, html, live, still):
    # Mismatched monitor/movie settings exercise both directions.
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=920),
                            reduced_motion="no-preference" if still else "reduce")
    try:
        page.route(URL, lambda route: route.fulfill(body=html, content_type="text/html"))
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(URL)
        js, wait = page.evaluate, page.wait_for_function
        wait("()=>window.mleko?.take && !mleko.take.read().busy && mleko.stage.last", timeout=65000)
        if page.locator('body[data-desk="perform"]').count():
            page.click('[data-desk-key="compose"] button')
        if page.locator('#safeRack[hidden]').count():
            page.click('[data-desk-key="setup"] button')
        assert page.get_attribute("#motion", "aria-pressed") == str(not still).lower()
        assert page.get_attribute("#safeMotion", "aria-pressed") == "false"
        if still:
            page.click("#safeMotion")
        if not live:
            page.click('[data-trace-key="live"] button')
        assert js("mleko.take.read().film.enabled") == live
        page.click('[data-trace-key="replay"] button')
        wait("mleko.trace.read().beat > 1")
        page.click('[data-take="record"] button')
        wait("mleko.take.read().status === 'recording'")
        assert page.locator("#safeMotion").is_disabled()
        if live:
            wait("mleko.take.read().film.live.encoded > 6")
        expected = "still" if still else "full"
        assert js("mleko.take.read().film.motion") == expected
        assert bool(js("mleko.stage.last.visual.reduced")) == (not still)
        if still:
            initial = js("mleko.stage.last.visual.beat")
            wait("b => mleko.stage.last.visual.beat > b", arg=initial)
        else:
            # A packed, moving movie must never leak onto a quiet monitor.
            js("""() => {
                const canvas=document.querySelector('#carbon'), ctx=canvas.getContext('2d');
                window.quietView=ctx.getImageData(0,0,canvas.width,canvas.height).data;
            }""")
            page.wait_for_timeout(225)
            assert js("""() => {
                const canvas=document.querySelector('#carbon'), ctx=canvas.getContext('2d');
                const current=ctx.getImageData(0,0,canvas.width,canvas.height).data;
                if(current.length!==quietView.length)return false;
                for(let i=0;i<current.length;i++) if(current[i]!==quietView[i])return false;
                return true;
            }""")
        # Activate the native monitor key without waiting for layout to
        # stabilize while the live encoder is working on the test CPU.
        js("document.querySelector('#motion').click()")
        wait("v => !!mleko.stage.last.visual.reduced===v", arg=still)
        js("document.querySelector('#motion').click()")
        wait("v => !!mleko.stage.last.visual.reduced===v", arg=not still)
        wait("mleko.take.read().seconds >= 1.1")
        assert js("mleko.take.act('stop')")
        wait("mleko.take.read().status==='ready' && !mleko.take.read().busy", timeout=45000)
        js("mleko.transport.pause()")
        film = js("mleko.take.read().film")
        assert film["motion"] == expected and not film["error"], film
        if live:
            assert film["live"]["status"] == "ready", film
        # A change made for the next recording must not retag this take.
        page.click("#safeMotion")
        assert js("mleko.take.read().film.motion") == expected
        with page.expect_download(timeout=60000) as download:
            page.click('[data-trace-key="movie"] button')
        result = inspect_movie(download.value.path(), film["frames"], still)
        assert not errors, errors
        return dict(path="live" if live else "deferred", movie=expected,
                    monitor="moving" if still else "reduced", **result)
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--player", type=Path, default=ROOT / "dist/Carbon-Live.html")
    args = parser.parse_args()
    html = args.player.read_bytes()
    executable = os.environ.get("CHROMIUM") or shutil.which("chromium")
    with sync_playwright() as pw, pw.chromium.launch(executable_path=executable, args=["--mute-audio"]) as browser:
        results = []
        for live in (True, False):
            for still in (False, True):
                result = check(browser, html, live, still)
                print(result, file=sys.stderr, flush=True)
                results.append(result)
        print(json.dumps(dict(playerSHA256=hashlib.sha256(html).hexdigest(), chromium=browser.version, checks=results), indent=2))
