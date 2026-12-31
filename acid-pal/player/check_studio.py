"""Drive the bundled panel against Rust and a private Linux ALSA null device."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
dist = Path(os.environ.get("ACID_PAL_DIST", root / "player/dist"))
origin = "https://localhost/Studio.html"
errors = []
messages = []


def button(cls):
    return page.locator(f".{cls} button")


def serve(route):
    if route.request.url == origin:
        route.fulfill(path=dist / "Studio.html", content_type="text/html")
    else:
        errors.append(route.request.url)
        route.abort()


def dispatch(message):
    host.stdin.write(message + "\n")
    host.stdin.flush()
    line = host.stdout.readline()
    messages.append((json.loads(message), json.loads(line)))
    return line


names = ("Cutoff", "Resonance", "Env Mod", "Decay", "Accent")


def deck(key=None, confirmed=False):
    return engine.evaluate("s => JSON.parse(AcidDials.render(JSON.stringify(s)))",
                           {"studio": True, "reply": messages[-1][1], "press": key, "confirmed": confirmed})


def push(reply):
    page.evaluate("detail => window.dispatchEvent(new CustomEvent('acid-studio', {detail}))", reply)


def press(key, *, confirmed=False, error=False):
    state = deck(key, confirmed)
    assert "command" in state, key
    result = json.loads(dispatch(json.dumps(state["command"])))
    assert bool(result["error"]) == error, (key, result["error"])
    push(result)
    return result


def native_face(index, gesture=None):
    # Exercise the actual bundle with a separate JS global and simulated
    # pointer input. The Mac uses JavaScriptCore and draws from these props.
    snapshot = messages[-1][1]
    controls = snapshot["controls"]
    target = controls["held"][index]
    value = snapshot["meter"]["values"][index] if target is None else target
    return engine.evaluate("s => JSON.parse(AcidDials.render(JSON.stringify(s)))",
                           {"epoch": controls["epoch"], "index": index, "value": value,
                            "held": target is not None, "gesture": gesture})


def native_edit(index, gesture):
    # Simulate the notification from AppKit. Only the web host drains the
    # meter on a Mac. This stdio driver also receives a snapshot per edit.
    epoch = messages[-1][1]["controls"]["epoch"]
    value = native_face(index, gesture)["edit"]["value"]
    result = json.loads(dispatch(json.dumps({"kind": "edit", "epoch": epoch, "index": index, "value": value})))
    assert not result["error"]
    notify(result["controls"])
    return result["controls"]


def notify(controls):
    page.evaluate("detail => window.dispatchEvent(new CustomEvent('acid-controls', {detail}))", controls)


def wait_for_holds(expected):
    # Watch the host reply, since the web controls also show optimistic turns.
    page.wait_for_function("values => values.every((x, i) => x === window.testControls.held[i])",
                           arg=expected, polling=25)
    for i, target in enumerate(expected):
        face = native_face(i)
        assert face["label"] == names[i] and face["held"] == (target is not None)
        if target is not None:
            assert face["value"] == target
        expect(page.get_by_role("slider", name=names[i])).to_have_attribute("aria-valuetext", face["valueText"])


with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
    config = Path(work) / "alsa.conf"
    config.write_text('pcm.!default { type null hint { show on description "Test null" } }\n')
    score = Path(work) / "Phase 2 preview.json"
    saved = Path(work) / "Test.take.json"
    rendered = Path(work) / "Test.wav"
    edited = Path(work) / "Edited.json"
    cli = root / "target/release/acid-pal-studio"
    score.write_text("{}")
    if os.environ.get("ACID_TEST_WEBKIT") == "1":
        browser = pw.webkit.launch(executable_path=pw.webkit.executable_path)
    else:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
                                     args=["--mute-audio", "--disable-gpu"])
    host = subprocess.Popen([cli, "--probe-stdio", score, saved, rendered, edited],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                            env=dict(os.environ, ALSA_CONFIG_PATH=str(config)))
    try:
        engine = browser.new_page()
        engine.add_script_tag(path=dist / "Dials.js")
        page = browser.new_page(viewport={"width": 1080, "height": 790})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route("**/*", serve)
        page.expose_function("acidCommand", dispatch)
        # WebKit exercises host-driven updates like the AppKit timer.
        # Chromium also checks the web polling fallback used by the CLI.
        clock = "true" if os.environ.get("ACID_TEST_WEBKIT") == "1" else "false"
        page.add_init_script("window.hostClock = " + clock + ";" + """
            let current = null, polling = false
            function observe(r) {
                if (!current || r.serial > current.serial) {
                    current = r
                    window.testControls = r.controls
                }
            }
            window.addEventListener('acid-studio', e => observe(e.detail))
            if (window.hostClock) setInterval(async () => {
                if (polling || !current || !(current.exporting || ['playing','stopping'].includes(current.phase))) return
                polling = true
                const detail = JSON.parse(await window.acidCommand('{"kind":"poll"}'))
                window.dispatchEvent(new CustomEvent('acid-studio', {detail}))
                polling = false
            }, 50)
            window.webkit = { messageHandlers: { acid: { async postMessage(command) {
                const response = await window.acidCommand(command)
                const snapshot = JSON.parse(response)
                observe(snapshot)
                return JSON.stringify({...snapshot, host_clock: window.hostClock})
            } } } }
            window.AudioContext = class { constructor() {throw Error('Unexpected Web Audio')} }
        """)
        page.goto(origin)
        expect(button("play")).to_be_enabled(timeout=15000)
        expect(page.get_by_role("slider")).to_have_count(5)
        expect(page.get_by_role("img", name="ACID PAL", exact=True)).to_be_visible()
        for key in ("replay", "save", "wav", "discard"):
            expect(button(key)).to_be_disabled()
        expect(page.locator(".scoreRoll .cell")).to_have_count(16)
        page.wait_for_function("Array.from(document.images).every(i => i.naturalWidth > 0)")
        for w, h in [(800, 640), (1080, 790)]:
            page.set_viewport_size({"width": w, "height": h})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.screenshot(path=dist / f"Studio-{w}.png", full_page=True)
        initial = messages[-1][1]
        assert len([k for k in deck()["keys"] if "pad" in k]) == 16
        first = page.locator(".scoreRoll .step0 button").first
        expect(first).to_have_text("D2")
        assert "command" not in deck("step0")
        changed = press("raise")
        expect(first).to_have_text("D♯2")
        expect(button("open")).to_be_disabled()
        push(initial)
        expect(first).to_have_text("D♯2")
        assert changed["dirty"] and "command" not in deck("demo")
        assert press("slide", error=True)["position"] == changed["position"]
        # Undo from the other view and make sure its real Rust response
        # reaches the native deck before mixing edits on one slot.
        button("undo").click()
        expect(first).to_have_text("D2")
        assert "command" not in deck("undo")
        button("next").click()
        expect(button("previous")).to_be_enabled()
        assert messages[-1][1]["position"]["bar"] == 2
        press("previous")
        expect(button("previous")).to_be_disabled()
        before_select = len(messages)
        button("step3").click()
        expect(page.locator(".stepDetail")).to_contain_text("STEP 04")
        assert len(messages) == before_select
        assert deck("step3")["keys"][13]["pad"]["selected"]
        press("accent")
        expect(button("accent")).to_have_attribute("aria-pressed", "true")
        button("longer").click()
        expect(page.locator(".stepDetail")).to_contain_text("5/12")
        assert "GATE 5/12" in deck()["sequence"]
        button("score").click()
        expect(button("undo")).to_be_disabled()
        expect(button("open")).to_be_enabled()
        assert messages[-1][1]["dirty"] is False
        saved_score = json.loads(edited.read_text())
        note = saved_score["patterns"][12]["steps"][3]["note"]
        assert note["accent"] and note["gate"] == 5 and note["pitch"] == 38
        press("score", error=True)
        assert json.loads(edited.read_text()) == saved_score
        press("demo")
        button("open").click()
        expect(page.get_by_role("status").last).to_contain_text("invalid score")
        expect(page.locator(".track strong")).to_have_text("Pressure Evolution")
        shutil.copyfile(os.environ.get("ACID_TEST_SCORE", root / "compositions/ap-001/pressure-evolution.json"), score)
        button("open").click()
        expect(page.locator(".track strong")).to_have_text("Phase 2 preview")
        # ALSA null consumes data as fast as the CPU can synthesize. Give input
        # tests a long temporary score so they can stop before natural completion.
        extended = json.loads((root / "compositions/ap-001/pressure-evolution.json").read_text())
        extended["performance"] *= 7
        score.write_text(json.dumps(extended))
        button("open").click()
        expect(page.locator(".track")).to_contain_text("252 BARS")
        cutoff = page.get_by_role("slider", name="Cutoff")
        older = native_edit(0, {"_tag": "Jumped", "position": 1})
        expect(cutoff).to_have_attribute("aria-valuenow", "6000")
        page.get_by_role("slider", name="Resonance").press("ArrowDown")
        expect(page.locator(".manual")).to_have_count(2)
        assert native_face(0, {"_tag": "Pressed", "at": 0})["angle"] == 135
        native_edit(0, {"_tag": "Moved", "at": -100, "fine": False})
        assert "edit" not in native_face(0, {"_tag": "Released"})
        notify(older)
        expect(cutoff).to_have_attribute("aria-valuetext", "490 Hz")
        expect(page.locator(".manual")).to_have_count(2)
        native_edit(0, "hold")
        expect(page.locator(".manual")).to_have_count(1)
        before = messages[-1][1]["controls"]["version"]
        cutoff.press("End")
        expect(cutoff).to_have_attribute("aria-valuenow", "6000")
        page.wait_for_function("v => window.testControls.version > v && window.testControls.held[0] === 6000"
                               " && window.testControls.held[1] !== null", arg=before, polling=25)
        assert native_face(0)["value"] == 6000 and native_face(0)["held"]
        button("reset").click()
        wait_for_holds([None] * 5)

        # Native turns reach every web control, including a held zero. A late
        # notification must not roll back the more recent targets.
        early = native_edit(0, {"_tag": "Jumped", "position": 0.5})
        for i, position in enumerate([0.61, 0.4, 0.5, 0.0], 1):
            native_edit(i, {"_tag": "Jumped", "position": position})
        notify(early)
        expect(page.locator(".manual")).to_have_count(5)
        for i, name in enumerate(names):
            expect(page.get_by_role("slider", name=name)).to_have_attribute("aria-valuetext", native_face(i)["valueText"])
        # Reverse the direction. Each web edit must leave all other holds alone.
        for name in names:
            page.get_by_role("slider", name=name).press("End")
        wait_for_holds([6000, 1, 1, 1500, 1])
        for i in (3, 1, 4, 0, 2):
            native_edit(i, "hold")
            expect(page.get_by_role("slider", name=names[i])).to_have_attribute("aria-valuetext", native_face(i)["valueText"])
        expect(page.locator(".manual")).to_have_count(0)
        for i in range(5):
            native_edit(i, "hold")
        expect(page.locator(".manual")).to_have_count(5)
        for i in (4, 1, 3, 2, 0):
            page.locator(".mode button").nth(i).click()
        wait_for_holds([None] * 5)
        expect(page.locator(".manual")).to_have_count(0)
        for period in (256, 512):
            begin = len(messages)
            button("small" if period == 256 else "large").click()
            button("square" if period == 256 else "saw").click()
            if period == 256:
                press("play")
            else:
                button("play").click()
            expect(button("open")).to_be_disabled()
            expect(page.locator(".health .stat").nth(1)).to_contain_text(str(period))
            expect(page.locator(".scoreRoll .playing")).to_have_count(1)
            page.locator(".mode button").first.click()
            expect(page.locator(".manual")).to_have_count(1)
            page.locator(".mode button").first.click()
            expect(page.locator(".manual")).to_have_count(0)
            # Accent reaches 100% in this score. Every dial has room to turn down.
            for n, name in enumerate(names, 1):
                page.get_by_role("slider", name=name).press("ArrowDown")
                expect(page.locator(".manual")).to_have_count(n)
            page.wait_for_function("document.querySelector('.db').textContent.indexOf('∞') === -1")
            page.screenshot(path=dist / f"Studio-{period}-running.png", full_page=True)
            state = deck()
            assert sum(k["pad"]["playing"] for k in state["keys"] if "pad" in k) == 1
            assert "command" not in deck("raise")
            button("reset").click()
            expect(page.locator(".manual")).to_have_count(0)
            if period == 512:
                press("stop")
            else:
                page.keyboard.press("Escape")
            expect(button("open")).to_be_enabled(timeout=10000)
            expect(page.locator(".output")).to_contain_text("STOPPED")
            assert messages[-1][1]["meter"]["finished"]
            edits = [reply["controls"]["held"] for c, reply in messages[begin:]
                     if c["kind"] in ("edit", "reset") and not reply["error"]]
            assert edits[0][0] is not None and edits[1] == [None] * 5
            assert any(None not in held for held in edits)
            assert edits[-1] == [None] * 5
            assert all("held" not in c for c, _ in messages[begin:])
        starts = [r for c, r in messages if c["kind"] == "play"]
        assert [(s["requested"], s["wave"]) for s in starts] == [(256, "square"), (512, "saw")]
        press("square")
        press("small")
        page.get_by_role("slider", name="Decay").press("ArrowUp")
        expect(page.locator(".manual")).to_have_count(1)
        # This is an immediate cross-window handoff. A queued animation
        # frame must not put this initial hold after the first native turns.
        start = press("record")
        assert start["controls"]["held"][3] is not None, start["controls"]
        expect(page.locator(".takeInfo")).to_contain_text("RECORDING")
        expect(button("save")).to_be_disabled()
        for i, pos in enumerate([0.5, 0.637, 0.419, 0.75, 0.824]):
            native_edit(i, {"_tag": "Jumped", "position": pos})
        expect(page.locator(".manual")).to_have_count(5)
        expect(page.locator(".takeInfo")).to_contain_text("6 moves")
        for i, name in enumerate(names):
            expect(page.get_by_role("slider", name=name)).to_have_attribute("aria-valuetext", native_face(i)["valueText"])
        native_edit(2, "hold")
        expect(page.locator(".manual")).to_have_count(4)
        expect(page.locator(".takeInfo")).to_contain_text("7 moves")
        button("reset").click()
        expect(page.locator(".takeInfo")).to_contain_text("11 moves")
        button("stop").click()
        expect(button("save")).to_be_enabled(timeout=10000)
        expect(page.locator(".takeInfo")).to_contain_text("UNSAVED")
        for key in ("open", "demo", "record"):
            expect(button(key)).to_be_disabled()
        assert "command" not in deck("record") and "command" not in deck("open")
        press("save")
        expect(button("record")).to_be_enabled()
        data = saved.read_bytes()
        doc = json.loads(data)
        assert doc["format"] == "acid-pal/studio-take/1" and doc["wave"] == "square"
        assert doc["score"]["performance"] == extended["performance"]
        assert len(doc["moves"]) == 11 and doc["moves"][0]["frame"] == 0, doc["moves"]
        turns = {move["index"]: move["value"] for move in doc["moves"][1:6]}
        assert [round(turns[0]), turns[1], turns[2], round(turns[3]), turns[4]] == [490, 0.637, 0.419, 671, 0.824]
        assert {move["index"] for move in doc["moves"][6:] if move["value"] is None} == set(range(5))
        assert doc["moves"][-1]["frame"] < doc["stop_frame"]
        frames = doc["stop_frame"] + doc["rate"] // 200
        button("save").click()
        expect(page.get_by_role("status").last).to_contain_text("File exists")
        assert saved.read_bytes() == data
        assert deck("discard")["confirm"] and "command" not in deck("discard")
        if browser.browser_type.name == "webkit":
            press("discard", confirmed=True)
        else:
            button("discard").click()
            expect(button("discard")).to_contain_text("SURE?")
            button("discard").click()
        expect(button("replay")).to_be_disabled()
        shutil.copyfile(saved, score)
        press("open")
        expect(button("replay")).to_be_enabled()
        button("large").click()
        button("saw").click()
        for name in names:
            page.get_by_role("slider", name=name).press("Home")
        prior = [40, 0, 0, 60, 0]
        wait_for_holds(prior)
        press("replay")
        expect(page.locator(".output")).to_contain_text("REPLAY")
        expect(page.locator(".manual")).to_have_count(0)
        expect(page.locator(".output")).to_contain_text("COMPLETE", timeout=45000)
        result = messages[-1][1]
        assert result["meter"]["frame"] == result["frames"] == frames
        assert result["meter"]["moves"] == 11 and result["take"]["wave"] == "square"
        assert result["requested"] == 512
        expect(page.locator(".manual")).to_have_count(5)
        wait_for_holds(prior)
        button("reset").click()
        press("wav")
        expect(page.get_by_role("status").last).to_contain_text("Exported", timeout=45000)
        with wave.open(str(rendered), "rb") as wav:
            assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes()) == (
                1, 3, doc["rate"], frames)
        ref = Path(work) / "Offline.wav"
        subprocess.run([cli, "--render-take", saved, ref], check=True, capture_output=True)
        assert ref.read_bytes() == rendered.read_bytes()
        print("Recorded at 256, saved, reopened, replayed at 512, exported identical WAVs.", frames, "frames")
        button("demo").click()
        expect(page.locator(".track strong")).to_have_text("Pressure Evolution")
        notify(early)
        expect(page.locator(".manual")).to_have_count(0)
        wait_for_holds([None] * 5)
        page.locator(".brand").click()  # Background Space invokes transport.
        page.keyboard.press("Space")
        expect(page.locator(".output")).to_contain_text("COMPLETE", timeout=30000)
        final = messages[-1][1]
        assert final["meter"]["finished"] and final["meter"]["frame"] == final["frames"] == 60 * final["rate"]
        assert final["position"]["bar"] == 36 and final["position"]["step"] == 16
        expect(button("open")).to_be_enabled()
        host.stdin.close()
        assert host.wait(timeout=10) == 0
        report = json.loads(host.stderr.read().splitlines()[-1])
        assert report["phase"] == "complete"
        assert report["rendered_frames"] == report["expected_frames"] == final["frames"]
        assert report["min_frames"] == report["max_frames"] == report["requested_frames"] == 512
        assert report["callbacks"] == (final["frames"] + 511) // 512
        assert "device" not in report and "name" not in report and "position" not in report
        assert not errors, errors
        print("Cross-panel pattern edits, undo, score save, take commands, stale snapshots and playhead passed.")
        print("Panel, file recovery, score import, five live controls, hold, reset and both periods passed.")
        print("All five native dials, both directions, zero holds, stale notifications and replay restoration passed with simulated input.")
        print("Pressure Evolution completed at bar 36 step 16, frame", final["frames"], "rate", final["rate"])
        print("Timing report buffer size, callback count and completion checks passed.")
        print(browser.browser_type.name, browser.version, "Linux CPAL null device. No hardware measurements.")
    finally:
        host.stdin.close()
        host.wait(timeout=10)
        browser.close()
