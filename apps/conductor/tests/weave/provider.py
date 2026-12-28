"""Check the packed player's shared stereo and pearl provider, with no external media."""
import argparse
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]

# Only the test page exposes the Weave adapter. Its compiler, discovery,
# transport and audio data are the same ones bundled in the player.
REGISTER = "views.set(key, view);"
TEST = r"""async () => {
  const view = window.testWeave;
  const engine = mleko.engine;
  const original = mleko.scores.Taffeta;
  const doc = document.getElementById('weave').contentDocument;
  const source = mleko.source;
  const active = engine.current;
  const check = (v, msg) => { if (!v) throw Error(msg); };
  function observe() {
    check(doc.querySelector('main').inert, 'Inactive view must remain inert');
    check(doc.getElementById('play').getAttribute('aria-label') === 'Play', 'Unexpected playback');
    check(engine.current === active && mleko.source === source, 'Background operation applied a plan');
  }
  function preview(code) {
    const plan = engine.check(code);
    check(plan.ok && plan.weave, plan.message || 'Expected a Weave plan');
    return plan;
  }
  const plan = preview(original);
  const pin = preview(original.replace('on pluck',
    'place(pearls, key: 5, at: 1535samples) on pluck'));
  const analysisOnly = engine.check(mleko.scores.Ice.replace('on kick as k', `
    let pins : Memory<Passage> = remember(song, keys: 9, length: 1s, fade: 3ms)
    place(pins, key: 5, at: 1535samples)
    bind ring.ripple <- pins[5].pulse
    on kick as k`));
  check(analysisOnly.analysis && !analysisOnly.weave, analysisOnly.message || 'Expected a stage bank');
  observe();
  const a = await view.prepareSignals(null,plan.weave);
  const field = await view.prepareSignals(null,null);
  check(a.points.length === 9 && field.points.length === 0, 'Unexpected number of pearls');
  check(field.sample(3).sideEnergy === a.sample(3).sideEnergy, 'Wrong recording for stereo field');
  const moved = await view.prepareSignals(null,pin.weave);
  const fifth = moved.points[4];
  check(fifth.key === 5 && fifth.kind === 'manual' && fifth.time === 1535/48000, 'Manual sample');
  check(fifth.time !== a.points[4].time, 'Pin mutated the prior controls');
  const bank = await view.prepareSignals(null,analysisOnly.analysis);
  check(bank.points.length === 9 && bank.points[4].length === 1, 'Wrong stage-only bank');
  check(bank.points[4].time === fifth.time, 'Bank-only timing differs');
  view.activate(original,plan);
  check(doc.getElementById('title').textContent === plan.title, 'Missing Weave after stage-only bank');
  view.suspend();
  observe();

  // Use deferred reads of the existing recording to control the order in
  // which files finish. Reconstruct the byte buffer for each decode.
  const content = () => Uint8Array.from(atob(mleko.music), c=>c.charCodeAt(0)).buffer;
  function deferred(name) {
    let count = 0, resolve;
    const promise = new Promise(done => { resolve=done; });
    return {
      name: name + '.mp3',
      arrayBuffer() { count++; return promise; },
      finish:resolve,
      get reads(){ return count; }
    };
  }
  const file = deferred('stage original');
  const old = view.prepareSignals(file,plan.weave);
  const next = view.prepareSignals(file,pin.weave);
  file.finish(content());
  check((await old) === null,'Older plan was not superseded');
  check((await next).points[4].time === fifth.time,'Lost the pin during scan');
  const restored = await view.prepareSignals(file,plan.weave);
  check(file.reads === 1,'Repeated file read while switching scores');
  check(JSON.stringify(restored.points) === JSON.stringify(a.points),'Changed source positions');
  observe();

  const late = deferred('late result');
  const pending = view.prepareSignals(late,pin.weave);
  const current = await view.prepareSignals(file,plan.weave);
  check(current.points.length === 9 && file.reads === 1,'Lost the previous recording');
  late.finish(new ArrayBuffer(0));
  check((await pending) === null,'Superseded decode reached the player');

  const cancelled = deferred('cancelled');
  const discard = view.prepareSignals(cancelled,plan.weave);
  view.cancelSignals();
  cancelled.finish(content());
  check((await discard) === null,'Cancelled result was installed');

  const broken = deferred('unreadable');
  const failed = view.prepareSignals(broken,plan.weave);
  broken.finish(new ArrayBuffer(0));
  let rejected = false;
  try { await failed; } catch { rejected = true; }
  check(rejected,'An unreadable recording must fail explicitly');
  const retained = await view.prepareSignals(file,plan.weave);
  check(retained.points.length === 9 && file.reads === 1,'Bad file replaced working decode');
  observe();

  // A field-only stage may be followed by a full Weave score. The latter
  // must be ready to use the same cached recording with all nine controls.
  const stereo = deferred('stereo only');
  const background = view.prepareSignals(stereo,null);
  stereo.finish(content());
  check((await background).points.length === 0, 'Field-only recording invented events');
  observe();
  view.activate(original,plan);
  check(doc.getElementById('name').textContent === 'stereo only','Field handoff lost recording');
  check(doc.querySelectorAll('.pin').length === 9, 'Pearls missing after field-only activation');
  view.suspend();
  observe();

  // Activation while another scan is pending reuses the pending File
  // request, and only the foreground result can install the new recording.
  const foreground = deferred('foreground handoff');
  const before = view.prepareSignals(foreground, pin.weave);
  view.activate(original,plan);
  const opened = view.loadAudio(foreground);
  foreground.finish(content());
  check((await before) === null, 'Foreground did not supersede background');
  check(await opened, 'Foreground recording did not load');
  check(foreground.reads === 1, 'Foreground handoff read the file twice');
  check(doc.getElementById('name').textContent === 'foreground handoff','Wrong handoff recording');
  view.suspend();
  observe();
  return {points:a.points, stereoAtThreeSeconds:field.sample(3), pinSeconds:fifth.time,
    sharedFileReads:file.reads, foregroundFileReads:foreground.reads};
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", default=shutil.which("chromium"))
    args = parser.parse_args()
    html = (ROOT / "dist/Mleko.html").read_text()
    assert html.count(REGISTER) == 1, "Expected the packed player's view registry"
    html = html.replace(REGISTER, REGISTER + " if (key === 'weave') window.testWeave = view;")
    with sync_playwright() as pw, pw.chromium.launch(
        executable_path=args.browser, args=["--mute-audio", "--enable-unsafe-swiftshader"]
    ) as browser:
        page = browser.new_page(offline=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_content(html)
        page.wait_for_function("() => !!window.mleko?.active")
        page.locator("[data-score=Ice]").click()
        page.wait_for_function("() => mleko.active === 'stage'")
        results = page.evaluate(TEST)
        assert not errors, errors
        print(json.dumps({"browser": browser.version, "provider": results}, indent=2))


if __name__ == "__main__":
    main()
