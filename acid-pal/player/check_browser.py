"""Optional integration test. Use Playwright and Chromium with a virtual secure origin."""
import json
import os
from zipfile import ZipFile
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).parent / "dist"
motion_device = "--motion-output" in sys.argv
check = "--output-check" in sys.argv or motion_device
loops = "--loop-check" in sys.argv
motion_check = "--motion-check" in sys.argv
fitted = "--fitted" in sys.argv or loops or motion_check or "--bank-check" in sys.argv
file = "Pressure-Motion-Check.html" if motion_device else "Pressure-Check.html" if check else "Pressure-Fit.html" if fitted else "Pressure-Live.html"
source = (root / file).read_bytes()
origin = "https://localhost/" + file

# Tap the real worklet's output and observe its regular meter replies.
tap = """
window.snapshots = []
window.AudioWorkletNode = class extends AudioWorkletNode {
  constructor(context, ...args) {
    if (window.trial) args[1].processorOptions.cache = window.trial.cache
    super(context, ...args)
    this.port.addEventListener("message", e => { if ("seq" in e.data) snapshots.push(e.data) })
    window.audioReport = () => ({
      rate: context.sampleRate, latency: context.baseLatency, seconds: context.currentTime,
      playback: context.playbackStats?.toJSON(), playout: context.playoutStats?.toJSON()
    })
    const analyser = context.createAnalyser()
    this.connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    window.energy = () => {
      analyser.getFloatTimeDomainData(samples)
      return samples.reduce((sum, x) => sum + x*x, 0)
    }
  }
}
"""

with sync_playwright() as tools:
    browser = tools.chromium.launch(executable_path=os.environ.get("CHROMIUM"),
                                    headless=True, args=["--mute-audio", "--disable-gpu"])
    page = browser.new_page(viewport={"width": 1150, "height": 890})
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: (print("Page error", error), errors.append(str(error))))
    page.on("console", lambda msg: print(msg.text[:300]) if msg.type == "error" else None)

    def serve(route):
        if route.request.url == origin:
            route.fulfill(content_type="text/html", body=source)
        else:
            errors.append(route.request.url)
            route.abort()

    page.route("**/*", serve)
    if "--fallback" in sys.argv:
        page.add_init_script("""
        window.scalarFallbackTested = false
        const compileModule = WebAssembly.compile
        let first = true
        WebAssembly.compile = bytes => {
          if (first) { first = false; window.scalarFallbackTested = true; throw new WebAssembly.CompileError("test SIMD rejection") }
          return compileModule(bytes)
        }
        """)
    if loops or motion_check or "--bank-check" in sys.argv:
        # Only the latency request and the optional loop buffer vary between runs.
        page.add_init_script("""
        window.AudioContext = class extends AudioContext {
          constructor(options) {
            super({ ...options, latencyHint: window.trial.hint / options.sampleRate })
          }
        }
        window.wraps = () => snapshots.reduce((n, s, i, rows) =>
          n + Number(i > 0 && rows[i-1].frame > s.frame), 0)
        """)
    page.add_init_script(tap)
    page.goto(origin)
    page.wait_for_selector("#plate")
    page.screenshot(path=root / ("check-idle.png" if check else "idle.png"), full_page=True)

    def press(key):
        page.locator("." + key + " button").click()

    def frame():
        return page.evaluate("snapshots.at(-1).frame")

    def drag(index, dy):
        box = page.locator(".dial [role=slider]").nth(index).bounding_box()
        x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y + dy, steps=4)
        page.mouse.up()

    if "--motion" in sys.argv:
        def save_motion(key, name):
            with page.expect_download(timeout=25000) as dl:
                press(key)
            dl.value.save_as(root / name)
            return (root / name).read_bytes()

        def import_motion(doc):
            with page.expect_file_chooser() as picker:
                press("motionOpen")
            picker.value.set_files(dict(name="Pressure.motion.json", mimeType="application/json", buffer=doc))

        page.set_viewport_size({"width": 1150, "height": 1060})
        press("cue29")
        press("edit")
        press("pad1")
        source_notes = page.locator(".cells").inner_text()
        page.keyboard.press("v")
        assert page.locator(".keep button").is_enabled()
        assert 1 <= page.locator(".cell.adjusted").count() <= 4
        assert page.locator(".up button").is_disabled()
        press("revert")
        assert page.locator(".cells").inner_text() == source_notes
        assert page.locator(".cell.adjusted").count() == 0
        press("vary")
        press("vary")
        page.screenshot(path=root / "variant.png", full_page=True)
        press("keep")
        assert page.locator(".pad5 button").get_attribute("aria-pressed") == "true"
        press("chain")
        for slot in [1, 5, 2]:
            press("pad" + str(slot))
        press("run")
        page.wait_for_function("snapshots.at(-1)?.playing && energy() > 0")
        page.keyboard.press("t")
        page.wait_for_function("snapshots.at(-1).waiting")
        page.wait_for_function("snapshots.at(-1).mode === 1 && !snapshots.at(-1).waiting")
        assert page.locator(".pad2 button").is_disabled()
        assert page.locator(".up button").is_disabled()
        for i, dy in enumerate([-44, 40, -48, -35, 55]):
            drag(i, dy)
        page.wait_for_function("snapshots.at(-1).count >= 5")
        page.wait_for_function("snapshots.at(-1).position === 1")
        page.screenshot(path=root / "motion.png", full_page=True)
        drag(0, 30)
        page.wait_for_function("document.querySelector('.motionSave button:not(:disabled)')", timeout=10000)
        print("Three-bar capture complete", flush=True)
        take = save_motion("motionSave", "user.motion.json")
        doc = json.loads(take)
        assert doc["order"] == [1, 5, 2] and doc["take"]["frames"] == round(3*240*48000/142)
        assert {row[1] for row in doc["take"]["moves"]} == set(range(5))
        assert doc["take"]["moves"][-1][0] > round(240*48000/142)
        assert doc["bank"]["slots"][0] != doc["bank"]["slots"][4]
        press("pad1")
        press("higher")
        changed = page.locator(".cells").inner_text()
        assert changed != source_notes
        page.reload()
        page.wait_for_selector("#plate")
        press("cue17")
        press("edit")
        press("pad1")
        assert page.locator(".cells").inner_text() == changed
        page.keyboard.press("p")
        page.wait_for_function("snapshots.at(-1)?.mode === 2 && energy() > 0")
        assert page.locator(".cells").inner_text() == source_notes
        assert page.locator(".cell.adjusted").count() == 0
        drag(1, 50)
        press("play")
        page.wait_for_function("snapshots.at(-1).mode === 2 && !snapshots.at(-1).playing && energy() === 0")
        paused = frame()
        page.wait_for_timeout(160)
        assert frame() == paused
        press("play")
        page.wait_for_function("f => snapshots.at(-1).frame > f && energy() > 0", arg=paused)
        page.wait_for_function("snapshots.at(-1).position === 1")
        press("stop")
        page.wait_for_function("!snapshots.at(-1).playing && energy() === 0")
        assert page.locator(".cells").inner_text() == changed
        damaged = json.loads(take)
        damaged["take"]["moves"][-1][0] = damaged["take"]["frames"]
        import_motion(json.dumps(damaged).encode())
        page.wait_for_function("document.querySelector('.hint').innerText.includes('unchanged')")
        assert json.loads(save_motion("motionSave", "check.motion.json")) == doc
        import_motion(take)
        page.wait_for_function("document.querySelector('.hint').innerText.includes('loaded')")
        save_motion("motionZip", "user-motion.zip")
        with ZipFile(root / "user-motion.zip") as archive:
            assert archive.testzip() is None
            assert json.loads(archive.read("Pressure.motion.json")) == doc
            assert json.loads(archive.read("levels.json"))["frames"] == doc["take"]["frames"]
            assert len([n for n in archive.namelist() if n.endswith(".wav")]) == 2
        press("motionDemo")
        page.wait_for_function("snapshots.at(-1).mode === 2 && snapshots.at(-1).count === 3503 && energy() > 0")
        page.set_viewport_size({"width": 320, "height": 770})
        page.screenshot(path=root / "motion-mobile.png", full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        press("stop")
        page.wait_for_function("!snapshots.at(-1).playing && energy() === 0")
        assert json.loads(save_motion("motionSave", "after-demo.motion.json")) == doc
        press("motionRec")
        page.wait_for_function("snapshots.at(-1).mode === 1 && snapshots.at(-1).frame > 26000")
        press("motionRec")
        page.wait_for_function("document.querySelector('.motionSave button:not(:disabled)')")
        if "--fallback" in sys.argv:
            assert page.evaluate("window.scalarFallbackTested")
        early = json.loads(save_motion("motionSave", "short.motion.json"))
        assert 26000 <= early["take"]["frames"] < 81127
        assert not errors, errors
        print("Variations, capture, automatic recall, frozen replay, override, import, rejection, demo and export passed.")
        browser.close()
        sys.exit(0)

    if motion_check or "--bank-check" in sys.argv:
        hint = 256 if "--frames-256" in sys.argv else 512
        page.evaluate("row => window.trial = row", dict(hint=hint, cache=True))
        # Steady playback with no screenshots, file I/O or simulated clicks
        # during the measured interval. The analyser observes worklet output.
        press("cue29")
        press("edit")
        page.keyboard.press("b")
        if motion_check:
            press("motionDemo")
            page.wait_for_function("snapshots.at(-1)?.mode === 2 && energy() > 0")
            start = page.evaluate("audioReport()")
            page.wait_for_function("snapshots.at(-1).mode === 0 && !snapshots.at(-1).playing",
                                   timeout=25000, polling=80)
            chain = [1, 5, 2, 3, 1, 2, 6, 3]
        else:
            press("run")
            page.wait_for_function("snapshots.at(-1)?.position === 1 && energy() > 0")
            start = page.evaluate("audioReport()")
            page.wait_for_function("""() => snapshots.filter((s,i,a) =>
                i && a[i-1].position === 0 && s.position === 1).length >= 4""", timeout=55000, polling=80)
            chain = [1, 1, 2, 3, 1, 2, 4, 3]
        end = page.evaluate("audioReport()")
        trace = page.evaluate("snapshots")
        positions = []
        for snap in trace:
            if not snap["playing"]:
                continue
            pos = snap["position"]
            if motion_check:
                assert snap["mode"] == 2 and snap["count"] == 3503
            assert snap["slot"] == chain[pos] and not snap["queued"] and snap["revised"]
            assert snap["reused"] == 0 and snap["minQuantum"] == snap["maxQuantum"] == 128
            if not positions or pos != positions[-1]:
                positions.append(pos)
        expected = list(range(8)) if motion_check else list(range(8)) * 3 + [0, 1]
        assert positions == expected, positions
        assert page.evaluate("!document.hidden")
        if not motion_check:
            assert page.evaluate("energy() > 0")
        row = dict(request=hint, base=round(end["latency"] * end["rate"]), rate=end["rate"],
                   bars=8 if motion_check else 24, seconds=round(end["seconds"] - start["seconds"], 4),
                   underruns=None, lostMs=None)
        if start.get("playback") and end.get("playback"):
            a, b = start["playback"], end["playback"]
            row.update(underruns=b["underrunEvents"] - a["underrunEvents"],
                       lostMs=round((b["underrunDuration"] - a["underrunDuration"]) * 1000, 2))
        print(json.dumps(row), flush=True)
        scenario = "motion" if motion_check else "bank"
        (root / f"{scenario}-check-{hint}.json").write_text(json.dumps(row, indent=2) + "\n")
        press("stop")
        assert not errors, errors
        browser.close()
        sys.exit(0)

    if "--bank" in sys.argv:
        def pick_bank(contents):
            with page.expect_file_chooser() as chooser:
                press("openBank")
            chooser.value.set_files({"name": "Pressure.bank.json", "mimeType": "application/json", "buffer": contents})

        def download_file(key, name):
            with page.expect_download(timeout=25000) as download:
                press(key)
            path = root / name
            download.value.save_as(path)
            return path

        press("cue29")
        press("edit")
        assert page.locator(".order").inner_text().replace("\n", "") == "AABCABDC"
        press("up")
        changed = page.locator(".step0").inner_text()
        press("pad5")
        press("higher")
        edited = page.locator(".step0").inner_text()
        assert changed != edited
        # Export must also work before the first user-activated AudioContext.
        with ZipFile(download_file("bounce", "bank-cold.zip")) as cold:
            assert len(json.loads(cold.read("Pressure.line.json"))["patterns"]) == 1
        press("copy")
        press("pad1")
        assert "AGAIN" in page.locator(".padStatus").inner_text()
        press("copy")
        press("chain")
        assert page.locator(".run button").is_disabled()
        for n in [5, 5, 3, 2, 1]:
            press("pad" + str(n))
        press("back")
        press("run")
        page.wait_for_function("snapshots.at(-1)?.slot === 5 && energy() > 0")
        page.wait_for_function("snapshots.at(-1)?.position === 1")
        page.screenshot(path=root / "bank.png", full_page=True)
        press("pad2")
        page.wait_for_function("snapshots.at(-1)?.queued === 2")
        assert page.evaluate("snapshots.at(-1).slot === 5")
        page.wait_for_function("snapshots.at(-1)?.slot === 2 && !snapshots.at(-1).queued")
        press("stop")
        page.wait_for_function("!snapshots.at(-1).playing && energy() === 0")
        saved = download_file("saveBank", "bank-test.json").read_bytes()
        bank = json.loads(saved)
        assert bank["chain"] == [5, 5, 3, 2] and bank["slots"][4]["cells"][0]["pitch"] == 51
        page.reload()
        page.wait_for_selector("#plate")
        press("cue29")
        press("edit")
        press("pad5")
        assert page.locator(".step0").inner_text() == edited
        press("down")
        bad = json.loads(saved)
        bad["chain"][1] = 8
        pick_bank(json.dumps(bad).encode())
        page.wait_for_function("document.querySelector('.hint').innerText.includes('unchanged')")
        assert page.locator(".step0").inner_text() != edited
        pick_bank(saved)
        page.wait_for_selector(".openBank [aria-pressed=true]")
        press("saveBank")
        assert page.locator(".step0").inner_text() != edited
        pick_bank(saved)
        page.wait_for_selector(".openBank [aria-pressed=true]")
        press("openBank")
        press("pad5")
        assert page.locator(".step0").inner_text() == edited
        press("run")
        page.wait_for_function("snapshots.at(-1)?.slot === 3 && snapshots.at(-1)?.position === 2 && energy() > 0")
        press("stop")
        page.wait_for_function("!snapshots.at(-1).playing && snapshots.at(-1).slot === 5 && !snapshots.at(-1).position")
        press("square")
        line = json.loads(download_file("line", "bank-test.line.json").read_bytes())
        assert len(line["patterns"]) == 4 and line["patch"]["wave"] == "square"
        with ZipFile(download_file("bounce", "bank-test.zip")) as bundle:
            assert bundle.testzip() is None
            assert json.loads(bundle.read("Pressure.line.json")) == line
            assert json.loads(bundle.read("Pressure.bank.json")) == bank
            assert json.loads(bundle.read("levels.json"))["frames"] == round(4 * 240 * 48000 / 142)
            assert len([name for name in bundle.namelist() if name.endswith("-Square.wav")]) == 2
        press("chain")
        for _ in range(16):
            press("pad1")
        page.set_viewport_size({"width": 320, "height": 790})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=root / "bank-mobile.png", full_page=True)
        press("chain")
        press("edit")
        assert not errors, errors
        if "--fallback" in sys.argv:
            assert page.evaluate("window.scalarFallbackTested")
        page.add_init_script('Object.defineProperty(window,"localStorage",{get(){throw Error("blocked")}})')
        page.reload()
        page.wait_for_selector("#plate")
        press("edit")
        press("pad6")
        assert "SESSION" in page.locator(".files .label").inner_text()
        backup = json.loads(download_file("saveBank", "bank-session.json").read_bytes())
        assert backup["slots"][5] and not backup["slots"][4]
        assert not errors, errors
        print("Bank persistence, quantised launches, repeats, copy protection, recall, file validation and matched export passed.")
        browser.close()
        sys.exit(0)

    if check:
        press("large")
        page.wait_for_function("window.energy && energy() > 0 && document.querySelector('.checkStatus').textContent.includes('Playing Pressure')")
        press("stop")
        page.wait_for_function("document.querySelector('.checkStatus').textContent.includes('Stopped')")
        assert page.locator(".save button").is_disabled()
        page.set_viewport_size({"width": 320, "height": 740})
        page.screenshot(path=root / "check-mobile.png", full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 1000, "height": 700})
        press("both")
        page.wait_for_function("window.energy && energy() > 0 && document.querySelector('.checkStatus').textContent.includes('Playing Pressure')")
        page.wait_for_function("snapshots.at(-1).rendered > 50000")
        if motion_device:
            assert page.evaluate("snapshots.at(-1).revised && snapshots.at(-1).count === 3503")
        page.screenshot(path=root / "check-live.png", full_page=True)
        page.wait_for_function("document.querySelector('.checkStatus').textContent.includes('Complete')", timeout=120000)
        page.screenshot(path=root / "check-results.png", full_page=True)
        with page.expect_download() as download:
            press("save")
        output = root / ("motion-check-result.json" if motion_device else "check-result.json")
        download.value.save_as(output)
        report = json.loads(output.read_bytes())
        print(json.dumps(report, indent=2))
        assert report["sound"] == ("Pressure Motion B Fitted Saw" if motion_device else "Pressure B Sweep Saw")
        assert [r["hintFrames"] for r in report["results"]] == [512, 256]
        for r in report["results"]:
            assert r["rendered"] == report["framesPerPass"] == (649014 if motion_device else 1947042)
            assert r["quantumMin"] == r["quantumMax"] == 128
            assert r["rate"] == 48000 and not r["hidden"]
            assert r["underruns"] is None or r["underruns"] >= 0
        assert not errors, errors
        browser.close()
        sys.exit(0)

    if loops:
        rows = []
        for hint, cache in [(512, False), (512, True), (256, True), (256, False)]:
            page.reload()
            page.wait_for_selector("#plate")
            page.evaluate("row => window.trial = row", dict(hint=hint, cache=cache))
            press("cue29")
            press("alternate")
            page.wait_for_selector(".pair [aria-pressed=true]")
            press("play")
            page.wait_for_function("snapshots.at(-1)?.playing && energy() > 0")
            # Measure steady playback from the first wrap through twelve more.
            page.wait_for_function("wraps() === 1")
            start = page.evaluate("audioReport()")
            page.wait_for_function("wraps() === 13", timeout=55000, polling=40)
            end = page.evaluate("audioReport()")
            trace = page.evaluate("snapshots")
            assert page.evaluate("energy() > 0 && !document.hidden")
            assert end["rate"] == start["rate"] == 48000
            wraps = 0
            last = trace[0]["frame"]
            for snap in trace:
                if snap["frame"] < last:
                    wraps += 1
                last = snap["frame"]
                assert 2271549 <= last < 2433803 and snap["revised"] == bool(wraps % 2)
                expected = max(0, (wraps-1)*162254 + last-2271549) if cache else 0
                assert snap["reused"] == expected
            assert wraps == 13
            before, after = start.get("playback"), end.get("playback")
            row = dict(request=hint, cache=cache, rate=end["rate"],
                       base=round(end["latency"] * end["rate"]) if end["latency"] else None,
                       blockMin=trace[-1]["minQuantum"], blockMax=trace[-1]["maxQuantum"],
                       seconds=round(end["seconds"]-start["seconds"], 4), wraps=wraps,
                       reused=trace[-1]["reused"], underruns=None, lostMs=None)
            if before and after:
                row.update(underruns=after["underrunEvents"] - before["underrunEvents"],
                           lostMs=round((after["underrunDuration"] - before["underrunDuration"])*1000, 2))
            print(json.dumps(row), flush=True)
            rows.append(row)
            press("stop")
            page.wait_for_function("!snapshots.at(-1).playing && energy() === 0")
        assert not errors, errors
        (root / "loop-check.json").write_text(json.dumps(rows, indent=2) + "\n")
        browser.close()
        sys.exit(0)

    if "--control" in sys.argv:
        # Match the output, analyser, latency hint and test duration, with a
        # constant source and no synthesizer, UI polling or control edits.
        page.locator(".imprint").click()
        page.evaluate("""async () => {
          const c = new AudioContext({sampleRate: 48000, latencyHint: 512/48000})
          const code = `class Copy extends AudioWorkletProcessor {
            process(i, o) { o[0][0].set(i[0][0]); return true }
          }
          registerProcessor('copy', Copy)`
          const url = URL.createObjectURL(new Blob([code], {type: "text/javascript"}))
          await c.audioWorklet.addModule(url)
          URL.revokeObjectURL(url)
          const node = new AudioWorkletNode(c, "copy", {outputChannelCount: [1]})
          const source = new ConstantSourceNode(c, {offset: 0.015})
          source.connect(node).connect(c.destination)
          source.start()
          await c.resume()
        }""")
        page.wait_for_function("energy() > 0")
        start = page.evaluate("audioReport()")
        page.wait_for_function("t => audioReport().seconds >= t", arg=start["seconds"] + 3894085/48000,
                               timeout=100000, polling=100)
        print("Copy-only worklet", start, "to", page.evaluate("audioReport()"), flush=True)
        assert page.evaluate("energy() > 0") and not errors, errors
        browser.close()
        sys.exit(0)
    if "--demo" in sys.argv:
        press("replay")
        page.wait_for_function("snapshots.at(-1)?.mode === 2 && energy() > 0")
        assert page.evaluate("snapshots.at(-1).count === 6424 && snapshots.at(-1).length === 1947042")
        page.wait_for_function("snapshots.at(-1).values[0] > 148")
        page.keyboard.press("b")
        page.wait_for_selector(".revised [aria-pressed=true]")
        page.screenshot(path=root / "demo.png", full_page=True)
        press("stop")
        page.wait_for_function("snapshots.at(-1).frame === 0 && energy() === 0")
        page.reload()
        page.wait_for_selector("#plate")
        print("Embedded demo started from a fresh page.")
    if fitted:
        press("cue29")
        page.keyboard.press("x")
        page.wait_for_selector(".alternate [aria-pressed=true]")
        press("play")
        page.wait_for_function("snapshots.at(-1)?.reused > 24000 && energy() > 0")
        page.wait_for_selector(".revised [aria-pressed=true]")
        page.screenshot(path=root / "alternate.png", full_page=True)
        press("blind")
        assert "AUTO X/Y" in page.locator(".alternate").inner_text()
        page.keyboard.press("2")
        page.wait_for_selector(".square [aria-pressed=true]")
        page.wait_for_function("snapshots.at(-1).reused > 168000")
        page.wait_for_selector(".revised [aria-pressed=true]")
        press("blind")
        press("alternate")
        page.wait_for_selector(".alternate [aria-pressed=false]")
        assert page.locator(".pair [aria-pressed=true]").count() == 1
        press("pair")
        press("stop")
        page.wait_for_function("!snapshots.at(-1).playing && energy() === 0")
        page.reload()
        page.wait_for_selector("#plate")
        print("Auto A/B, blind X/Y, waveform selection and return to manual passed.")
    # Set up the first phrase before audio is unlocked.
    drag(0, -52)
    press("cue29")
    press("pair")
    press("play")
    page.wait_for_function("snapshots.at(-1)?.playing && energy() > 0.0001")
    start = frame()
    print("First output at", start, "samples", flush=True)
    assert 2270560 < start < 2433810
    assert page.evaluate("snapshots.at(-1).values[0] > 270")
    page.keyboard.press("b")
    page.keyboard.press("2")
    page.wait_for_selector(".revised [aria-pressed=true]")
    page.wait_for_selector(".square [aria-pressed=true]")
    page.wait_for_function("start => snapshots.at(-1).frame > start", arg=start)
    for i, dy in enumerate([30, -67, 58, 86], 1):
        drag(i, dy)
    page.wait_for_function("document.querySelectorAll('.manual').length === 5")
    page.wait_for_timeout(220)
    actual = page.evaluate("snapshots.at(-1).values")
    knobs = page.locator(".dial [role=slider]").evaluate_all(
        "els => els.map(el => Number(el.getAttribute('aria-valuenow')))")
    print("Panel", knobs, "DSP", actual, flush=True)
    assert all(abs(a - b) < 1e-6 for a, b in zip(actual, knobs))
    page.wait_for_function("snapshots.some((s,i) => i && s.frame < snapshots[i-1].frame)")
    assert page.evaluate("snapshots.every(s => s.frame >= 2271549 && s.frame < 2433803)")
    assert page.evaluate("energy() > 0")
    page.locator(".mode button").nth(1).click()
    page.wait_for_function("document.querySelectorAll('.manual').length === 4")
    page.keyboard.press("r")
    page.wait_for_function("document.querySelectorAll('.manual').length === 0")
    press("pair")
    press("cue37")
    page.wait_for_function("snapshots.at(-1).frame > 2920500")
    page.keyboard.press("a")
    page.keyboard.press("1")
    page.wait_for_selector(".previous [aria-pressed=true]")
    page.wait_for_selector(".saw [aria-pressed=true]")
    page.keyboard.press("Space")
    page.wait_for_function("!snapshots.at(-1).playing && !snapshots.at(-1).peak && energy() === 0")
    paused = frame()
    page.wait_for_timeout(150)
    assert frame() == paused
    page.keyboard.press("Space")
    page.wait_for_function("f => snapshots.at(-1).frame > f && energy() > 0", arg=paused)
    press("repeat")
    page.wait_for_selector(".repeat [aria-pressed=true]")
    bar = page.locator(".timeline [role=slider]")
    box = bar.bounding_box()
    bar.click(position={"x": box["width"] * 0.52, "y": 20})
    page.wait_for_function("snapshots.at(-1).frame > 1900000 && snapshots.at(-1).frame < 2100000")
    press("cue29")
    press("pair")
    press("revised")
    drag(0, -35)
    drag(3, -48)
    page.wait_for_timeout(380)
    for width, height in [(1150, 890), (768, 900), (390, 844), (320, 760)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(180)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        page.screenshot(path=root / f"live-{width}.png", full_page=True)
    press("stop")
    page.wait_for_function("snapshots.at(-1).frame === 0 && !snapshots.at(-1).playing && energy() === 0")
    print("Browser audio", page.evaluate("audioReport()"), flush=True)
    if "--take" in sys.argv:
        page.set_viewport_size({"width": 1180, "height": 940})
        press("reset")
        press("cue17")
        press("record")
        page.wait_for_function("snapshots.at(-1).mode === 1")
        for index, travel in [(0, -45), (1, 30), (2, -60), (3, -56), (4, 61)]:
            drag(index, travel)
        press("store")
        press("reset")
        press("recall")
        page.wait_for_function("snapshots.at(-1).held.every(v => v >= 0)")
        page.screenshot(path=root / "recording.png", full_page=True)
        page.wait_for_function("snapshots.at(-1).mode === 2")
        assert page.evaluate("snapshots.at(-1).length === 162254")
        assert page.evaluate("snapshots.at(-1).count >= 5")
        press("blind")
        page.wait_for_selector(".blind [aria-pressed=true]")
        page.keyboard.press("b")
        assert page.locator(".revised").inner_text() == "Y"
        press("blind")
        if fitted:
            assert page.locator(".filter button").count() == 0
            assert "FITTED" in page.locator(".revised").inner_text()
        else:
            press("filter")
            press("accent")
        press("stop")
        page.wait_for_function("!snapshots.at(-1).playing && energy() === 0")
        with page.expect_download(timeout=25000) as download:
            press("export")
        path = root / "take-test.zip"
        download.value.save_as(path)
        with ZipFile(path) as bundle:
            assert bundle.testzip() is None
            contents = bundle.read("Pressure.take.json")
            take = json.loads(contents)
            assert take["bar"] == 17 and {m[1] for m in take["moves"]} == set(range(5))
            assert len([n for n in bundle.namelist() if n.endswith(".wav")]) == 2
            if fitted:
                assert any("B-Fitted" in n for n in bundle.namelist())
            print("Export", bundle.read("levels.json").decode(), flush=True)
        with page.expect_file_chooser() as pick:
            press("load")
        pick.value.set_files({"name": "Pressure.take.json", "mimeType": "application/json", "buffer": contents})
        page.wait_for_function("document.querySelector('.hint').innerText.includes('Take loaded')")
        press("replay")
        page.wait_for_function("snapshots.at(-1).mode === 2 && energy() > 0")
        press("stop")
        page.wait_for_function("snapshots.at(-1).frame === 0 && !snapshots.at(-1).playing && energy() === 0")
        print("Recording, two-bar replay, patch memory, blind switching, export and import passed.")
    if "--edit" in sys.argv:
        page.set_viewport_size({"width": 1150, "height": 920})
        press("cue17")
        press("edit")
        assert page.locator(".cells button").count() == 16
        assert page.locator(".tie button").is_disabled()
        assert page.locator(".record button").count() == 0
        press("play")
        page.wait_for_function("snapshots.at(-1).playing && energy() > 0")
        press("step1")
        press("higher")
        press("up")
        press("emphasis")
        press("slide")
        press("shorter")
        assert page.locator(".step1").inner_text() == "D♯3"
        assert "6 of 12" in page.locator(".editTools .label").first.text_content()
        page.wait_for_function("snapshots.at(-1).step >= 6 && energy() > 0")
        page.screenshot(path=root / "editor.png", full_page=True)
        page.set_viewport_size({"width": 360, "height": 800})
        press("tie")
        assert page.locator(".step1").inner_text() == "TIE"
        press("rest")
        assert page.locator(".step1").inner_text() == "–"
        press("undo")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=root / "editor-mobile.png", full_page=True)
        press("stop")
        page.wait_for_function("!snapshots.at(-1).playing && energy() === 0")
        assert frame() == round(16*240*48000/142)
        press("edit")
        page.wait_for_selector(".timeline")
        press("stop")
        page.wait_for_function("snapshots.at(-1).frame === 0")
        print("Live editing, scratch rewind and return to Pressure passed.")
    if "--performance" in sys.argv:
        page.set_viewport_size({"width": 1280, "height": 800})
        press("pair")
        press("reset")
        page.wait_for_selector(".pair [aria-pressed=false]")
        page.wait_for_selector(".repeat [aria-pressed=false]")
        start = page.evaluate("audioReport()")
        press("play")
        for bar, key, channel, travel in [
            (5, "a", 0, -38), (9, "b", 1, 52), (17, "2", 2, -45),
            (23, "a", 3, -34), (29, "b", 4, 77), (33, "1", 0, 50),
            (37, "r", 1, 25), (41, "a", 0, -17),
        ]:
            page.wait_for_function("f => snapshots.at(-1).frame >= f",
                                   arg=round((bar-1)*240*48000/142), timeout=25000)
            page.keyboard.press(key)
            drag(channel, travel)
        page.keyboard.press("r")
        page.wait_for_function("snapshots.at(-1).frame === 3894085 && !snapshots.at(-1).playing",
                               timeout=25000)
        result = page.evaluate("audioReport()")
        print("Full performance", start, "to", result)
        page.wait_for_function("snapshots.at(-1).peak === 0 && energy() === 0")

    if "--fallback" in sys.argv:
        assert page.evaluate("window.scalarFallbackTested")
    assert not errors, errors
    print("Audio, controls, mode changes, cueing, loop wrap, pause and stop passed with no external requests.")
    browser.close()
