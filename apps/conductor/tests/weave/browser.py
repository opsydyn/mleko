"""Offline checks for Taffeta's editor, discovery controls and shared engine lifecycle."""
import argparse
import json
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]


def exercise(page):
    page.set_content((ROOT / "dist/Mleko.html").read_text())
    page.locator("[data-score=Taffeta]").click()
    frame = page.frame_locator("#weave")
    find = frame.locator
    expect(find(".pin")).to_have_count(9, timeout=15000)
    expect(find("#title")).to_have_text("Taffeta")
    expect(find("#choose")).to_be_enabled()
    page.evaluate("window.originalWasm = window.mleko.engine.wasm; void 0")

    # Load a local recording under a different name to distinguish it from the demo.
    recording = {
        "name": "local recording.mp3",
        "mimeType": "audio/mpeg",
        "buffer": (ROOT / "assets/loop.mp3").read_bytes(),
    }
    find("#file").set_input_files(recording)
    expect(find("#name")).to_have_text("local recording", timeout=15000)
    find("#discover").click()
    expect(find("#results .result")).to_have_count(9)
    lock = find("#results .result:nth-child(6) .lock")
    lock.click()
    expect(lock).to_have_text("Unpin")
    pinned = page.evaluate("mleko.engine.current.weave.positions[5]")
    assert isinstance(pinned, int)
    find("#profiles").get_by_role("button", name="Width").click()
    expect(find("#focusName")).to_have_text("Width")
    assert page.evaluate("mleko.engine.current.weave.positions[5]") == pinned
    assert page.evaluate("mleko.engine.current.weave.discovery") == {
        "beats": 0, "transients": 0, "width": 1,
    }
    assert page.evaluate("mleko.engine.check(mleko.source).weave.positions[5]") == pinned
    lock.click()
    assert page.evaluate("mleko.engine.current.weave.positions[5]") is None
    find("#finder .primary").click()

    # With a local file the first pearl is selected. Move it one sample from the start.
    find("#timeline").press("Home")
    find("#timeline").press("ArrowRight")
    assert page.evaluate("mleko.engine.current.weave.positions[0]") == 1
    find("#edit").click()
    source = page.evaluate("mleko.source")
    assert find("#code").input_value() == source
    draft = source.replace("threads: 92", "threads: 128")
    find("#code").fill(draft)
    expect(find("#diagnostic")).to_contain_text("128 threads")
    assert page.evaluate("mleko.engine.current.weave.threads") == 92
    find("#apply").click()
    assert page.evaluate("mleko.engine.current.weave.threads") == 128
    assert page.evaluate("mleko.source") == draft
    expect(find("#name")).to_have_text("local recording")
    expect(find("#focusName")).to_have_text("Width")

    # A stage score larger than the native 16 KiB portion must reach the host.
    midway = (ROOT / "Midway.mleko").read_text()
    assert len(midway.encode()) > 16384
    find("#edit").click()
    find("#code").fill(midway.replace("float ax = abs(x);", "float ax = missing(x);"))
    expect(find("#diagnostic.bad")).to_contain_text("Unsupported shader function missing")
    find("#apply").click()
    assert page.evaluate("mleko.source") == draft
    assert page.evaluate("mleko.active") == "weave"
    find("#editor [data-close]").click()
    find("body").evaluate("""(body, code) => {
        const data = new DataTransfer();
        data.items.add(new File([code], 'stage.mleko', {type: 'text/plain'}));
        body.dispatchEvent(new DragEvent('drop', {dataTransfer: data, bubbles: true}));
    }""", midway)
    page.wait_for_function("() => mleko.active === 'stage' && mleko.engine.current.kind === 'stage'")
    assert page.evaluate("mleko.source") == midway
    page.locator("[data-score=Taffeta]").click()
    expect(find("#name")).to_have_text("local recording")

    # Hold both file reads until after the frame is hidden and shown again.
    # A stale score must never send the host back to stage. A stale audio read
    # must be discarded before its deliberately empty buffer reaches the decoder.
    find("body").evaluate("""body => {
        function defer(name, method) {
            const file = {name, [method]: () => new Promise(resolve => {
                window[method + 'Done'] = resolve;
            })};
            const event = new Event('drop', {bubbles: true});
            Object.defineProperty(event, 'dataTransfer', {value: {files: [file]}});
            body.dispatchEvent(event);
        }
        defer('late.mp3', 'arrayBuffer');
        defer('late.mleko', 'text');
    }""")
    expect(find("#status")).to_contain_text("Reading audio")
    page.locator("[data-score=Ice]").click()
    page.wait_for_function("() => mleko.active === 'stage'")
    page.locator("[data-score=Taffeta]").click()
    expect(find("#title")).to_be_visible()
    find("body").evaluate("""async (body, code) => {
        window.textDone(code);
        window.arrayBufferDone(new ArrayBuffer(0));
        await new Promise(resolve => setTimeout(resolve, 0));
    }""", (ROOT / "Ice.mleko").read_text())
    assert page.evaluate("mleko.active") == "weave"
    assert page.evaluate("mleko.engine.wasm === originalWasm")
    expect(find("#status")).not_to_contain_text("Cannot read")
    expect(find("#name")).to_have_text("local recording")
    expect(find("#play")).to_have_attribute("aria-label", "Play")

    # A hybrid keeps its typed score while the audio file crosses frame boundaries.
    page.locator("[data-score=Duet]").click()
    expect(find("#title")).to_have_text("Duet")
    find("#timeline").press("End")
    hybrid = page.evaluate("mleko.source")
    assert "on pluck(dots)" in hybrid and "place(pearls," in hybrid
    page.evaluate("window.duetPlan = mleko.engine.current; void 0")
    page.locator("[data-view=stage]").click()
    stage = page.frame_locator("#stage")
    expect(stage.locator("#track")).to_have_text("local recording", timeout=15000)
    stage.locator("#audioFile").set_input_files({**recording, "name": "from stage.mp3"})
    expect(stage.locator("#track")).to_have_text("from stage", timeout=15000)
    page.locator("[data-view=weave]").click()
    expect(find("#name")).to_have_text("from stage", timeout=15000)
    assert page.evaluate("mleko.engine.current === duetPlan")
    assert page.evaluate("mleko.source") == hybrid
    return {"pearls": 9, "retainedPin": pinned, "stageBytes": len(midway.encode())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", default=shutil.which("chromium"))
    args = parser.parse_args()
    with sync_playwright() as pw, pw.chromium.launch(
        executable_path=args.browser, args=["--mute-audio", "--enable-unsafe-swiftshader"]
    ) as browser:
        page = browser.new_page(viewport={"width": 1320, "height": 854}, offline=True)
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        results = exercise(page)
        assert not errors, errors
        print(json.dumps({"browser": browser.version, "weave": results}, indent=2))


if __name__ == "__main__":
    main()
