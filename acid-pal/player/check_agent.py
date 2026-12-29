"""Check a real MCP review packet in the built, offline Effect Knobs studio."""
import json
import os
from pathlib import Path
import shutil
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

dist = Path(os.environ.get("ACID_PAL_DIST", Path(__file__).resolve().parent / "dist"))
packet = dist/"Agent-Review.acid.json"
output = dist/"agent"
output.mkdir(exist_ok=True)
origin = "https://localhost/"
errors = []


def serve(route):
    for file in ("ACID-PAL-Agent-Review.html", "ACID-PAL-Variations.html"):
        if route.request.url == origin+file:
            route.fulfill(path=dist/file, content_type="text/html")
            return
    errors.append(route.request.url)
    route.abort()


def key(name):
    return page.locator(f".{name} button")


def ready():
    expect(key("save")).to_be_enabled(timeout=30000)


def take(name, seed):
    expect(page.locator(".B .trackName")).to_have_text(name, timeout=30000)
    expect(page.locator(".actor")).to_have_text("codex")
    expect(page.locator(".generateGroup output")).to_have_text(seed)
    ready()


def export(name):
    with page.expect_download() as download:
        key("save").click()
    path = output/(name+".zip")
    download.value.save_as(path)
    ready()
    return path


def load(file):
    with page.expect_file_chooser() as picker:
        key("open").click()
    picker.value.set_files(file)


def gains(index):
    page.wait_for_function("""i => window.bus && bus.length >= 3 &&
      bus.slice(-2).every((g,j)=>Math.abs(g.gain.value-Number(i===j))<.0001) &&
      bus.at(-3).gain.value === 1""", arg=index)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
                                 args=["--mute-audio", "--disable-gpu"])
    page = browser.new_page(viewport={"width": 1250, "height": 930})
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("**/*", serve)
    page.add_init_script("""
        window.starts=[]
        const start=AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start=function(t,offset){
          starts.push([Math.round(t*48000), Math.round(offset*48000), this.buffer.length])
          return start.call(this,t,offset)
        }
        window.AudioContext=class extends AudioContext {
          constructor(opts){ super(opts); window.bus=[] }
          createGain(){ const n=super.createGain(); bus.push(n); return n }
        }
    """)
    page.goto(origin+"ACID-PAL-Agent-Review.html")
    take("glide", "0339")
    assert page.locator(".channel output").all_text_contents() == ["0%", "0%", "75%", "50%"]
    expect(page.locator(".loop")).to_have_text("LOOP 29–36")
    expect(page.locator(".patternLabel")).to_have_text("PAT 18")
    expect(page.locator(".merge")).to_be_disabled()
    expect(page.locator(".rev")).to_contain_text("R00")
    badge = page.get_by_role("img", name="ACID PAL", exact=True)
    expect(badge).to_have_count(1)
    expect(page.locator(".edition")).to_contain_text("AGENT REVIEW")
    for w, h in [(320, 820), (390, 880), (800, 890), (1250, 930)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("document.documentElement.scrollWidth <= innerWidth")
        page.wait_for_function("Array.from(document.images).every(i=>i.naturalWidth>0)")
        assert page.locator(".submission").evaluate("(el)=>el.scrollWidth <= el.clientWidth")
        assert badge.evaluate("""img => {
          const box = img.getBoundingClientRect()
          const brand = img.closest('.brand')
          return img.src.startsWith('data:image/') && box.width > 100 &&
            Math.abs(box.height - box.width * img.naturalHeight / img.naturalWidth) < 1 &&
            brand.scrollWidth <= brand.clientWidth && box.bottom <= document.querySelector('.screen').getBoundingClientRect().top
        }""")
        page.screenshot(path=output/f"review-{w}.png", full_page=True)
    export("glide")
    key("play").click()
    gains(0)
    page.keyboard.press("b")
    gains(1)
    page.keyboard.press("a")
    gains(0)
    rows = page.evaluate("starts")
    assert len(rows) == 2 and rows[0] == rows[1] and rows[0][1:] == [0, 640000]
    page.keyboard.press("2")
    take("lift", "3993")
    gains(1)
    starts = page.evaluate("starts")
    assert starts[2] == starts[3] and starts[2][1] == (starts[2][0]-starts[0][0]) % 640000
    page.keyboard.press("l")
    page.wait_for_function("starts.length === 6")
    assert page.evaluate("starts[4].slice(1)") == [0, 2880000]
    page.locator(".loop").click()
    page.wait_for_function("starts.length === 8")
    assert page.evaluate("starts[6].slice(1)") == [0, 640000]
    page.keyboard.press("Escape")
    expect(page.locator(".patternLabel")).to_have_text("PAT 18")
    page.screenshot(path=output/"lift.png",full_page=True)
    lift = export("lift")
    key("approve").click()
    expect(page.locator(".merge")).to_be_enabled()
    page.keyboard.press("3")
    take("punch", "0473")
    expect(page.locator(".merge")).to_be_disabled()
    export("punch")
    print("Three proposals, dials, synced A/B, 640000-frame loop and full playback passed.", flush=True)

    # Approve and merge only inside the disposable test browser.
    key("approve").click()
    page.locator(".merge").click()
    expect(page.locator(".rev")).to_contain_text("R01", timeout=30000)
    with ZipFile(export("approved-test")) as merged, ZipFile(output/"punch.zip") as preview:
        assert merged.read("scores/main.json") == preview.read("scores/preview.json")
        assert preview.read("A-main.mid") != preview.read("B-preview.mid")
        assert merged.read("A-main.mid") == preview.read("B-preview.mid")
        entry = json.loads(merged.read("branches/history/00000010.json"))
        assert entry == {"version": 1, "id": 10, "operation": {"branch":"main", "expected":0,
                          "action":{"kind":"merge","source":"punch","source_revision":2}}}
    key("undo").click()
    expect(page.locator(".rev")).to_contain_text("R02", timeout=30000)
    expect(page.locator(".merge")).to_be_disabled()
    with ZipFile(export("undo-test")) as restored, ZipFile(output/"punch.zip") as preview:
        original = json.loads(preview.read("scores/main.json"))
        assert json.loads(restored.read("scores/main.json")) == dict(original, revision=2)
        for ext in ("wav", "mid"):
            assert restored.read("A-main."+ext) == preview.read("A-main."+ext)
    load(lift)
    take("lift", "3993")
    expect(page.locator(".merge")).to_be_disabled()
    expect(page.locator(".rev")).to_contain_text("R00")

    page.goto(origin+"ACID-PAL-Variations.html")
    ready()
    expect(badge).to_be_visible()
    expect(page.locator(".edition")).to_contain_text("VARIATIONS")
    broken = json.loads(packet.read_bytes())
    broken["proposals"][2]["revision"] = 1
    load({"name":"stale.acid.json", "mimeType":"application/json", "buffer":json.dumps(broken).encode()})
    expect(page.locator(".status")).to_contain_text("expected revision 1, found 2")
    expect(page.locator(".B .trackName")).to_have_text("take-303")
    load(packet)
    take("glide", "0339")
    expect(page.locator(".merge")).to_be_disabled()
    assert not errors, errors
    print("Guarded acceptance, exact merge, undo, ZIP replay and fresh/stale imports passed.")
    browser.close()
