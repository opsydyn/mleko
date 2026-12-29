"""Exercise the actual offline variation instrument in an isolated, muted Chromium."""
import io
import json
import os
from pathlib import Path
import shutil
import tempfile
import wave
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

dist = Path(os.environ.get("ACID_PAL_DIST", Path(__file__).resolve().parent / "dist"))
url = "https://localhost/ACID-PAL-Variations.html"
example = dist / "Variations-Example.zip"
errors = []


def serve(route):
    if route.request.url == url:
        route.fulfill(path=dist / "ACID-PAL-Variations.html", content_type="text/html")
    else:
        errors.append(route.request.url)
        route.abort()


def button(name):
    return page.locator(f".{name} button")


def press(name):
    button(name).click()


def ready():
    expect(button("save")).to_be_enabled(timeout=20000)


def saved():
    return page.evaluate("JSON.parse(localStorage.getItem('acid-pal.variations.1'))")


def export(path):
    with page.expect_download() as download:
        press("save")
    download.value.save_as(path)
    ready()


def load(file):
    with page.expect_file_chooser() as picker:
        press("open")
    picker.value.set_files(file)


def gains(index):
    page.wait_for_function("""chosen => window.bus && bus.length >= 3 &&
        bus.slice(-2).every((g,i) => Math.abs(g.gain.value - Number(i === chosen)) < .0001)
        && bus.at(-3).gain.value === 1""", arg=index)


def note(label):
    expect(page.locator(".B .trackName")).to_have_text(label, timeout=15000)


def revision(n):
    expect(page.locator(".rev")).to_contain_text(f"R{n:02d}", timeout=15000)


with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(
        executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
        args=["--mute-audio", "--disable-gpu"],
    )
    page = browser.new_page(viewport={"width": 1230, "height": 850})
    page.set_default_timeout(12000)
    page.route("**/*", serve)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""
        window.starts = []
        const start = AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start = function(time, offset) {
          starts.push([Math.round(time*48000),Math.round(offset*48000),this.buffer.length])
          return start.call(this,time,offset)
        }
        window.AudioContext = class extends AudioContext {
          constructor(opts) {super(opts); window.bus = []}
          createGain() {const g=super.createGain(); bus.push(g); return g}
        }
    """)
    page.goto(url)
    ready()
    note("take-303")
    expect(page.locator(".changes")).to_have_text("8 STEPS CHANGED")
    expect(page.get_by_role("slider")).to_have_count(4)
    expect(page.locator(".merge")).to_be_disabled()
    assert len(saved()["archive"]["history"]) == 6
    for w, h in [(320, 780), (390, 850), (800, 800), (1230, 850)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("Array.from(document.images).every(i => i.naturalWidth > 0)")
    page.screenshot(path=dist / "Variations.png", full_page=True)
    page.locator(".step7").click()
    expect(page.locator(".detail")).to_contain_text("D4")
    page.locator(".step7").click()
    export(example)
    with ZipFile(example) as bundle:
        preview = bundle.read("scores/preview.json")
        original = json.loads(bundle.read("scores/main.json"))
        assert json.loads(bundle.read("comparison.json"))["targetLUFS"] == -22
        for track in ["A-main.wav", "B-preview.wav"]:
            with wave.open(io.BytesIO(bundle.read(track))) as audio:
                assert audio.getparams()[:4] == (1, 3, 48000, 324507)

    press("play")
    gains(0)
    page.wait_for_selector(".cursor")
    page.keyboard.press("b")
    gains(1)
    press("A")
    gains(0)
    rows = page.evaluate("starts")
    assert len(rows) == 2 and rows[0] == rows[1] and rows[0][1:] == [0, 324507]
    page.keyboard.press("2")
    note("take-304")
    gains(1)
    rows = page.evaluate("starts")
    assert len(rows) == 4 and rows[2] == rows[3]
    assert rows[2][1] == (rows[2][0] - rows[0][0]) % 324507
    page.keyboard.press("Space")
    expect(page.locator(".cursor")).to_have_count(0)
    page.keyboard.press("Space")
    page.wait_for_function("starts.length === 6")
    assert page.evaluate("starts.at(-1)[1]") > 0
    page.keyboard.press("Escape")
    print("Matched playback, switches, synchronized branch selection and pause passed.")

    press("approve")
    expect(page.locator(".merge")).to_be_enabled()
    assert len(saved()["archive"]["history"]) == 6
    press("take0")
    note("take-303")
    expect(page.locator(".merge")).to_be_disabled()
    press("approve")
    page.locator(".merge").click()
    revision(1)
    assert len(saved()["archive"]["history"]) == 7
    after = Path(tmp) / "after.zip"
    export(after)
    with ZipFile(after) as bundle:
        assert bundle.read("scores/main.json") == preview
    press("take1")
    note("take-304")
    expect(page.locator(".status")).to_contain_text("both branches changed")
    expect(button("approve")).to_be_disabled()
    expect(page.locator(".merge")).to_be_disabled()
    export(after)
    with ZipFile(after) as bundle:
        assert "B-source.mid" in bundle.namelist() and "B-preview.mid" not in bundle.namelist()
    press("undo")
    revision(2)
    export(after)
    with ZipFile(after) as bundle:
        assert json.loads(bundle.read("scores/main.json")) == dict(original, revision=2)
    press("undo")
    revision(3)
    page.reload()
    ready()
    revision(3)
    assert len(saved()["archive"]["history"]) == 9
    print("Approval, guarded merge, conflict, undo, redo and reload passed.")

    full = Path(tmp) / "full.zip"
    with ZipFile(example) as source, ZipFile(full, "w") as archive:
        history = [f for f in source.namelist() if f.startswith("branches/history/") and f.endswith(".json")]
        space = 1024 * 1024
        for path in history:
            data = source.read(path)
            archive.writestr(path, data)
            space -= len(data)
        archive.writestr("branches/base.json", source.read("branches/base.json").ljust(space))
        archive.writestr("panel.json", source.read("panel.json"))
    load(full)
    expect(page.locator(".status")).to_contain_text("Source only. Browser project history exceeds 1 MiB.")
    expect(button("approve")).to_be_disabled()
    expect(page.locator(".merge")).to_be_disabled()
    export(after)
    with ZipFile(after) as bundle:
        assert "B-source.wav" in bundle.namelist() and "B-preview.wav" not in bundle.namelist()
        assert len(saved()["archive"]["history"]) == 6
    print("A full journal reopens for audition and export with approval disabled.")

    load(example)
    revision(0)
    note("take-303")
    press("approve")
    slider = page.get_by_role("slider", name="Octave")
    slider.press("ArrowUp")
    expect(page.locator(".channel output").first).not_to_have_text("35%")
    expect(page.locator(".merge")).to_be_disabled()
    expect(button("approve")).to_be_disabled()
    press("patternUp")
    press("seedUp")
    page.locator(".generate").click()
    note("take-304-2")
    records = saved()["archive"]["history"]
    assert len(records) == 12
    action = json.loads(records[7])["operation"]["action"]
    assert action["pattern"] == 2 and action["change"]["octave"] > 35
    assert action["change"]["seed"] == 304
    page.locator(".generate").click()
    note("take-307")
    revision(0)
    press("prev")
    note("take-304-2")
    saved_now = saved()
    load({"name": "invalid.json", "mimeType": "application/json", "buffer": b"{}"})
    expect(page.locator(".status")).to_contain_text("invalid score")
    assert saved() == saved_now
    load({"name": "locked.json", "mimeType": "application/json",
          "buffer": json.dumps(dict(original, locked=True)).encode()})
    expect(page.locator(".status")).to_contain_text("Locked score")
    expect(page.locator(".generate")).to_be_disabled()
    export(after)
    with ZipFile(after) as bundle:
        assert "branches/history/" in bundle.namelist()
        assert bundle.read("A-main.mid").startswith(b"MThd")
        assert not any(s.startswith("B-") for s in bundle.namelist())
    silent = dict(original, locked=True,
                  patterns=[dict(p, steps=["rest"] * 16) for p in original["patterns"]])
    load({"name": "silent.json", "mimeType": "application/json", "buffer": json.dumps(silent).encode()})
    expect(page.get_by_text("UNITY", exact=True)).to_be_visible()
    expect(page.locator(".generate")).to_be_disabled()
    export(after)
    with ZipFile(after) as bundle:
        metadata = json.loads(bundle.read("comparison.json"))
        assert metadata["targetLUFS"] is None
        assert metadata["levels"] == [{"lufs": None, "peakDbfs": None, "gainDb": 0}]
        with wave.open(io.BytesIO(bundle.read("A-main.wav"))) as wav:
            assert wav.getnframes() == metadata["frames"] == 324507
            assert not any(wav.readframes(wav.getnframes()))
        # Only tempo, time signature and the delayed end of track. No notes.
        midi = bundle.read("A-main.mid")
        assert midi[22:26] == b"\0\xff\x51\x03" and midi[29:37] == b"\0\xff\x58\x04\x04\x02\x18\x08"
        assert midi[37:] == b"\x84\xd8\x00\xff\x2f\0"  # 4 bars at 4,800 PPQN
    print("Locked all-rest score preserved silent PCM, MIDI duration and unity gain.")
    load(Path(__file__).resolve().parents[1] / "compositions/ap-001/pressure-evolution.json")
    expect(page.locator(".patternLabel")).to_have_text("PAT 13", timeout=20000)
    press("patternUp")
    page.locator(".generate").click()
    note("take-303")
    jump = page.locator(".jump")
    expect(jump).to_have_attribute("title", "Cue bar 5. Changes in bars 2, 5, 31")
    for destination in [31, 2, 5]:
        jump.click()
        expect(jump).to_have_text(f"BAR {destination:02d} ›")
    long_project = dist / "Pressure-Evolution-Variations.zip"
    export(long_project)
    with ZipFile(long_project) as bundle:
        metadata = json.loads(bundle.read("comparison.json"))
        assert metadata["frames"] == 2880000
        assert metadata["changes"][0]["bars"] == [2, 5, 31]
    print("Pressure Evolution generation and direct cueing of bars 2, 5 and 31 passed.")
    load(example)
    expect(page.locator(".patternLabel")).to_have_text("PAT 01", timeout=20000)
    note("take-303")
    page.evaluate("localStorage.setItem('acid-pal.variations.1', 'other session')")
    press("take2")
    note("take-305")
    expect(page.locator(".local")).to_have_text("SESSION ONLY")
    assert page.evaluate("localStorage.getItem('acid-pal.variations.1')") == "other session"
    assert not errors, errors
    print("Dial, seed, pattern, history paging, ZIP, invalid import, lock and tab safeguards passed.")
    browser.close()
