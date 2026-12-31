"""Compare the two shipped Effect Knobs renderers, including their input bindings.

A deterministic bridge holds the score still so every button sees the same
snapshot. check_studio.py separately exercises real Rust mutations and audio.
"""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from playwright.sync_api import expect, sync_playwright


dist = Path(os.environ.get("ACID_PAL_DIST", Path(__file__).parent / "dist")).resolve()
notes = ["rest"] * 16
notes[0] = {"note": {"pitch": 38, "gate": 5, "accent": True, "slide": False}}
notes[1] = {"note": {"pitch": 45, "gate": 8, "accent": False, "slide": True}}
notes[2] = "tie"
notes[15] = {"note": {"pitch": 96, "gate": 11, "accent": True, "slide": False}}
initial = dict(serial=1, name="Pressure", notice="", error=None, phase="ready", mode="live", take=None,
               unsaved=False, dirty=False, host_clock=True, locked=False, rate=48000, requested=512,
               period=512, revision="9007199254740993", wave="saw", exporting=False, loaded=False,
               bpm=144, bars=3, swing=52, device="", xruns=0, rt_denied=False,
               controls=dict(epoch=17, version=92, held=[None] * 5),
               position=dict(bar=2, step=1, pattern=13, notes=notes),
               meter=dict(frame=0, callbacks=0, moves=0, peak=0, over_budget=0, long_gaps=0,
                          min_frames=0, max_frames=0, max_gap_us=0, overflow=False, values=[40, 0, 0, 60, 0]))
take = dict(rate=48000, frames=48000, wave="square", moves=5)
names = ["Cutoff", "Resonance", "Env Mod", "Decay", "Accent"]


def settle():
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")


def render(**data):
    return native.evaluate("m => JSON.parse(AcidDials.render(JSON.stringify(m)))", data)


def deck(key=None, confirmed=False):
    return render(studio=True, reply=page.evaluate("window.snapshot"), press=key, confirmed=confirmed)


def push(**patch):
    page.evaluate("""r => {
      window.snapshot = {...r, serial:window.snapshot.serial+1}
      dispatchEvent(new CustomEvent('acid-studio',{detail:window.snapshot}))
    }""", {**initial, **patch})
    settle()
    compare()


def compare():
    state = deck()
    expected = {k["id"]: [k["disabled"], k["on"]] for k in state["keys"]}
    actual = page.evaluate("""() => Object.fromEntries([...document.querySelectorAll('.key:not(.mode)')]
        .map(k => [k.classList[1], [k.querySelector('button').disabled,
          k.querySelector('button').getAttribute('aria-pressed') === 'true']]))""")
    assert len(expected) == 42 and actual == expected, {
        k: (expected.get(k), actual.get(k)) for k in set(expected) | set(actual) if expected.get(k) != actual.get(k)}
    pads = [k for k in state["keys"] if "pad" in k]
    for cls in ("playing", "selected"):
        selector = ".cell.playing" if cls == "playing" else ".cell.playing, .cell.selected"
        active = page.locator(selector).evaluate_all("cells => cells.map(c => c.querySelector('.key').classList[1])")
        assert active == [p["id"] for p in pads if p["pad"][cls]], (cls, active)
    expect(page.locator(".output")).to_contain_text(state["status"])
    expect(page.locator(".takeInfo strong")).to_have_text(state["take"])
    expect(page.get_by_role("status").last).to_have_text(state["message"])


def exercise(key, confirmed=False):
    expected = deck(key, confirmed)
    page.locator(".key." + key + " button").click()
    settle()
    emitted = page.evaluate("window.commands.splice(0)")
    assert emitted == ([expected["command"]] if "command" in expected else []), (key, emitted, expected.get("command"))
    if expected["confirm"]:
        expect(page.locator(".key.discard button")).to_have_text("SURE?")
    else:
        compare()
    tested.add(key)
    return expected.get("command")


tested = set()
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
                                 args=["--mute-audio", "--disable-gpu"])
    try:
        native = browser.new_page()
        native.add_script_tag(path=dist / "Dials.js")
        page = browser.new_page(viewport={"width": 1080, "height": 790})
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.add_init_script("window.snapshot = " + json.dumps(initial) + """
          window.commands = []
          window.webkit = {messageHandlers: {acid: {async postMessage(text) {
            const command = JSON.parse(text)
            if (command.kind !== 'poll') window.commands.push(command)
            window.snapshot = {...window.snapshot,serial:window.snapshot.serial+1}
            return JSON.stringify(window.snapshot)
          }}}}
        """)
        origin = "https://localhost/Studio.html"
        page.route("**/*", lambda route: route.fulfill(path=dist / "Studio.html", content_type="text/html")
                   if route.request.url == origin else route.abort())
        page.goto(origin)
        expect(page.locator(".play button")).to_be_enabled(timeout=15000)
        compare()
        # Assistive technology can send an accessibility click with no pointerdown.
        for activation in ['click', 'Enter', 'Space', 'assistive']:
            target = page.locator('.key.saw button')
            if activation == 'assistive':
                target.evaluate('el => el.click()')
            elif activation == 'click':
                target.click()
            else:
                target.press(activation)
            settle()
            assert page.evaluate("window.commands.splice(0)") == [deck("saw")["command"]], activation
        # Space belongs to the focused hardware control. Only the background
        # transport shortcut may start playback with Space.
        page.locator(".key.square button").press("Space")
        settle()
        assert page.evaluate("window.commands.splice(0)") == [deck("square")["command"]]
        page.get_by_role("slider", name="Cutoff").press("Space")
        settle()
        assert page.evaluate("window.commands.splice(0)") == []
        page.keyboard.press("p")
        settle()
        assert page.evaluate("window.commands.splice(0)") == [deck("play")["command"]]
        page.locator(".brand").click()
        page.keyboard.press("Space")
        settle()
        assert page.evaluate("window.commands.splice(0)") == [deck("play")["command"]]
        for i in range(16):
            assert exercise("step" + str(i)) is None
        exercise("step1")
        for key in ["lower", "raise", "shorter", "longer", "accent", "slide", "tie", "rest"]:
            cmd = exercise(key)
            assert cmd["revision"] == initial["revision"] and cmd["epoch"] == 17 and cmd["step"] == 2
        for key in ["previous", "next", "reset", "square", "saw", "small", "large", "play", "stop",
                    "record", "demo", "open", "score"]:
            assert exercise(key)
        push(dirty=True)
        assert exercise("undo")["revision"] == initial["revision"]
        push(locked=True)
        push(take=take, unsaved=True)
        for key in ["replay", "save", "wav"]:
            assert exercise(key)
        assert exercise("discard") is None
        assert exercise("discard", True) == {"kind": "discard", "confirmed": True}
        assert len(tested) == 42, tested
        for state in [dict(take=take, exporting=True), dict(phase="playing", mode="replay", take=take),
                      dict(phase="playing", mode="record", period=256), dict(phase="stopping"),
                      dict(phase="fault", error="Output disconnected")]:
            push(**state)
        for step in range(1, 17):
            push(phase="playing", position={**initial["position"], "step": step})
        page.evaluate("detail => dispatchEvent(new CustomEvent('acid-studio',{detail}))", initial)
        page.keyboard.press("r")
        page.keyboard.press("t")
        settle()
        compare()
        assert page.evaluate("window.commands.length") == 0
        assert render(studio=True, reply=initial)["status"] == "PLAYING"
        page.keyboard.press("Escape")
        assert page.evaluate("window.commands.splice(0)") == [{"kind": "stop"}]
        push()
        for i, name in enumerate(names):
            dial = dict(index=i, epoch=17, value=initial["meter"]["values"][i], held=False)
            page.get_by_role("slider", name=name).press("End")
            settle()
            assert page.evaluate("window.commands.splice(0)") == [
                render(**dial, gesture={"_tag": "Jumped", "position": 1})["edit"]]
            page.locator(".mode button").nth(i).click()
            settle()
            assert page.evaluate("window.commands.splice(0)") == [render(**dial, gesture="hold")["edit"]]
        # A load in the other window must retire the web pointer capture.
        # Moving the old drag must not emit a turn for the newly loaded score.
        box = page.get_by_role("slider", name="Cutoff").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y - 10)
        settle()
        assert page.evaluate("window.commands.splice(0).at(-1).epoch") == 17
        push(loaded=True, controls={**initial["controls"], "epoch": 18, "version": 93})
        page.mouse.move(x, y - 25)
        page.mouse.up()
        settle()
        assert page.evaluate("window.commands.splice(0)") == []
        assert not errors, errors
        print("Matched 42 keys, 16 playhead positions, 5 dial endpoints and 5 holds.")
        print("Stale snapshots, guards, exact large revisions, confirmation and shortcuts passed.")
        page.close()
        native.close()

        # Execute a native trace against a private Rust WASM instance. Then
        # replay the same gestures in the real offline Chain Studio page and
        # compare both the visible controls and the exact saved score bytes.
        trace = json.loads(subprocess.check_output(
            ["node", "parity-trace.mjs"],
            cwd=Path(__file__).parent, env={**os.environ, "ACID_PAL_DIST": str(dist)}))
        page = browser.new_page(viewport={"width": 1180, "height": 1130}, accept_downloads=True)
        page.on("pageerror", lambda error: errors.append(str(error)))
        origin = "https://localhost/ACID-PAL-Chain.html"
        page.route("**/*", lambda route: route.fulfill(path=dist / "ACID-PAL-Chain.html", content_type="text/html")
                   if route.request.url == origin else route.abort())
        page.goto(origin)
        page.locator(".key.edit button").click()
        expect(page.locator(".copy button")).to_be_enabled(timeout=20000)
        comparisons = 0
        for item in trace["steps"]:
            # The browser writes IndexedDB asynchronously after the first edit.
            if not item["keys"]["recover"]["disabled"]:
                expect(page.locator(".recover button")).to_be_enabled()
            settle()
            # Browser navigation and moment controls have no headless score command.
            actual = page.evaluate("""() => [...document.querySelectorAll('.key:not(.mode,.momentMark,.deskKeys .key)')].map(k => {
              const b=k.querySelector('button')
              return [k.classList[1],b.disabled,b.getAttribute('aria-pressed')==='true']
            })""")
            assert len(actual) >= 90, len(actual)
            for key, disabled, on in actual:
                expected = item["keys"][key]
                assert [disabled, on] == [expected["disabled"], expected["on"]], (item["id"], key, disabled, on, expected)
                comparisons += 1
            if item["lane"] >= 0:
                page.get_by_role("slider", name=item["id"]).press("End")
            elif item["id"] == "score":
                with tempfile.TemporaryDirectory() as work, page.expect_download() as transfer:
                    page.locator(".score button").click()
                    result = Path(work) / "trace.json"
                    transfer.value.save_as(result)
                    data = result.read_bytes()
                    assert data == base64.b64decode(trace["score"])
            else:
                page.locator(".key." + item["id"] + " button").click()
        assert not errors, errors
        print("Chain Studio matched", comparisons, "button states across", len(trace["steps"]), "actions.")
        print("Independent Rust editors saved identical scores,", len(data), "bytes. Stale edit rejected.")
    finally:
        browser.close()
