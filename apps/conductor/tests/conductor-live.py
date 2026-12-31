"""Record through the packed, offline Live player and decode the actual exports.

python3 tests/conductor-live.py --seconds 10 [--save /path/to/take.mkv]
python3 tests/conductor-live.py --seconds 60 [--disk]
"""
import argparse
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import wave

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://live.test/player'

# Capture the Blob passed to a real download action. Avoid creating a second
# Chromium download on disk and never transport an entire movie through CDP.
HOOK = """(() => {
  const blobs = new Map(), create = URL.createObjectURL, revoke = URL.revokeObjectURL;
  const click = HTMLAnchorElement.prototype.click;
  window.exportsForTest = new Map();
  URL.createObjectURL = blob => {
    const url = create.call(URL, blob);
    blobs.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = url => { blobs.delete(url); revoke.call(URL, url); };
  HTMLAnchorElement.prototype.click = function() {
    if (!this.download || !blobs.has(this.href)) return click.call(this);
    exportsForTest.set(this.download, blobs.get(this.href));
  };
})()"""


def transfer(page, file, suffix):
    page.wait_for_function('ext => [...exportsForTest.keys()].some(k => k.endsWith(ext))', arg=suffix)
    name, size = page.evaluate("""ext => {
      const name = [...exportsForTest.keys()].find(k => k.endsWith(ext));
      window.exportBlob = exportsForTest.get(name);
      exportsForTest.delete(name);
      return [name, exportBlob.size];
    }""", suffix)
    perform_session = suffix == '.mleko-session' and page.locator('#deskRail').count()
    assert name == ('Conductor-Perform' if perform_session else 'Conductor-Live') + suffix, name
    digest = hashlib.sha256()
    with file.open('wb') as target:
        for pos in range(0, size, 2**21):
            encoded = page.evaluate("""pos => new Promise((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(r.result.split(',')[1]);
              r.onerror = () => reject(r.error);
              r.readAsDataURL(exportBlob.slice(pos, pos + 2097152));
            })""", pos)
            chunk = base64.b64decode(encoded, validate=True)
            digest.update(chunk)
            target.write(chunk)
        assert size == target.tell() and size > 0
    page.evaluate('window.exportBlob = null')
    return dict(name=name, bytes=size, sha256=digest.hexdigest())


def capture(page, options, report, movie, wav):
    js, wait = page.evaluate, page.wait_for_function
    page.add_init_script(HOOK)
    if options.disk:
        # Replace just the native picker with a real, private writable file.
        page.add_init_script("""window.showSaveFilePicker = async opts => {
          const dir = await navigator.storage.getDirectory();
          return window.liveFile = await dir.getFileHandle(opts.suggestedName, {create:true});
        }""")
    page.goto(URL)
    wait('()=>window.mleko?.take && !mleko.take.read().busy && mleko.stage.last', timeout=65000)
    if page.locator('body[data-desk="perform"]').count():
        page.click('[data-desk-key="compose"] button')
        page.wait_for_selector('#traceRack', state='visible')
    assert js('mleko.take.read().film.enabled && mleko.trace.read().linked')
    if options.loop:
        js('() => {for(const i of [0,1])mleko.transport.setLoop(i,true);}')
    before = js('mleko.source')
    page.click('[data-trace-key="replay"] button')
    wait('mleko.trace.read().beat > 1')
    page.click('[data-take="record"] button')
    wait('mleko.take.read().status === "recording"')
    report['transportStart'] = js('mleko.transport.stats')
    report['loop'] = options.loop
    report['checks'] = []
    start, moves = time.monotonic(), 0
    while True:
        take = js('mleko.take.read()')
        assert take['linked'] and take['status'] == 'recording' and not take['error'], take
        assert take['film']['live']['status'] != 'failed', take
        assert time.monotonic() - start < options.seconds * 2 + 15, take
        if take['seconds'] >= options.seconds:
            break
        if moves % 25 == 0:
            decks = js('[0,1].map(i=>mleko.transport.state(i))')
            if options.loop:
                assert all(d['loop'] and d['playing'] for d in decks), decks
            report['checks'].append(dict(audioSeconds=take['seconds'],
                encoded=take['film']['live']['encoded'],queued=take['film']['live']['queued'],
                elapsed=time.monotonic()-start, decks=decks))
            print('Recording', take['seconds'], take['film'].get('live'), flush=True)
        js("""i => {
          const el = document.getElementById("traceTouch");
          el.value = (i*173 + 42) % 1001;
          el.dispatchEvent(new Event("input", {bubbles:true}));
        }""", moves)
        moves += 1
        page.wait_for_timeout(200)

    report['transportStop'] = js('mleko.transport.stats')
    stop = time.monotonic()
    report.update(wallSeconds=round(stop-start, 3), gestures=moves, recording=take)
    page.click('[data-take="stop"] button')
    wait("""() => {
      const t = mleko.take.read();
      return t.error || (t.status === 'ready' && !t.busy &&
        (t.film.live?.status === 'ready' || t.film.error || t.film.live?.error));
    }""", timeout=90000)
    report['stopSeconds'] = round(time.monotonic()-stop, 3)
    final = report['take'] = js('mleko.take.read()')
    print('Stopped', final, flush=True)
    js('mleko.transport.pause()')
    assert final['paired'] and final['moves'] == moves > 0 and not final['error'], final
    score = js('mleko.source')
    assert score != before and not js('mleko.trace.read().writing')
    film = final['film']
    live = film['live']
    assert live['status'] == 'ready' and not film['error'], film
    count = math.ceil(final['frames'] * 60 / final['sampleRate'])
    assert count == film['frames'] == live['scheduled'] == live['written'] == live['encoded'], film
    assert 0 < live['peak'] <= 180 and live['queued'] == 0, film
    assert 0 < take['film']['live']['written'] <= live['beforeStop'] <= count, film
    report['tailFrames'] = count - live['beforeStop']
    report['encodedPerAudioSecondBeforeStop'] = live['beforeStop'] * final['sampleRate'] / live['samplesBeforeStop']
    if options.photo:
        page.screenshot(path=options.photo, full_page=True)
    if page.locator('#safeShare').count() and not js("mleko.take.read().safety.archive"):
        if page.locator('#safeRack[hidden]').count():
            page.click('[data-desk-key="setup"] button')
        page.click('#safeShare')
        assert js("mleko.take.read().safety.archive")
    if options.disk:
        page.click('[data-trace-key="disk"] button')
        wait('() => window.liveFile && !mleko.take.read().busy', timeout=60000)
        js('async () => { exportsForTest.set(liveFile.name, await liveFile.getFile()); }')
    else:
        page.click('[data-trace-key="movie"] button')
    report['movie'] = transfer(page, movie, '.mkv')
    assert report['movie']['bytes'] == live['bytes']
    page.click('[data-take="wav"] button')
    report['wav'] = transfer(page, wav, '.wav')
    if options.session:
        assert js("mleko.take.act('export')")
        report['session'] = transfer(page,options.session,'.mleko-session')
        options.session.with_suffix('.mleko').write_text(score)
    return score.encode('utf-8')


def verify(movie, wav, score, report):
    result, take = report['movie'], report['take']
    rate, frames, count = take['sampleRate'], take['frames'], take['film']['frames']
    meta = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-of', 'json', '-show_packets', '-show_entries',
        'packet=stream_index,pts,duration,size:stream=codec_name,width,height,avg_frame_rate,'
        'sample_rate,channels,time_base:stream_tags=filename:format=duration', movie]))
    video, audio, attachment = meta['streams']
    codec = take['film']['live']['codec']
    assert video['codec_name'] == ('h264' if codec == 'avc' else codec)
    assert (video['width'], video['height'], video['avg_frame_rate']) == (1920, 1080, '60/1')
    assert video['time_base'] == audio['time_base'] == '1/1000000'
    assert (audio['channels'], audio['codec_name'], int(audio['sample_rate'])) == (2, 'pcm_s24le', rate)
    assert attachment['tags']['filename'] == 'Live.mleko'
    pictures, sounds = ([p for p in meta['packets'] if p['stream_index'] == j] for j in (0, 1))
    assert len(pictures) == len(sounds) == count
    end = round(1e6 * frames / rate)
    assert abs(float(meta['format']['duration']) * 1e6 - end) < 1
    for i, (v, a) in enumerate(zip(pictures, sounds)):
        assert v['pts'] == round(i * 1e6 / 60), (i, v)
        assert v['pts'] + v['duration'] == (pictures[i+1]['pts'] if i+1 < count else end), (i, v)
        sample = i * rate // 60
        assert a['pts'] == round(1e6 * sample / rate), (i, a)
        assert int(a['size']) == 6 * (min(frames, (i+1) * rate // 60) - sample), (i, a)

    attached = movie.with_suffix('.mleko')
    pcm = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-xerror', '-dump_attachment:t:0', attached, '-i', movie,
        '-map', '0:a', '-c:a', 'copy', '-f', 's24le', 'pipe:1'])
    assert attached.read_bytes() == score
    with wave.open(str(wav), 'rb') as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()) == (2, 3, rate, frames)
        assert w.readframes(frames) == pcm and any(pcm)
    # Decode without ffmpeg inventing frames to fill timestamp gaps.
    pixels = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-xerror', '-i', movie, '-map', '0:v',
        '-vf', 'scale=64:36:flags=area', '-pix_fmt', 'gray', '-fps_mode', 'passthrough',
        '-f', 'rawvideo', 'pipe:1'])
    size = 64 * 36
    assert len(pixels) == count * size
    distinct = len({pixels[i:i+size] for i in range(0, len(pixels), size)})
    assert distinct > count // 2, (distinct, count)
    result.update(codec=video['codec_name'], width=1920, height=1080, fps=60, decoded=count,
                  distinctThumbnails=distinct, timestampsChecked=count*2, endUs=end,
                  audio=audio['codec_name'], exactStereo=True, exactScore=True,
                  scoreSHA256=hashlib.sha256(score).hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seconds', type=float, default=10)
    parser.add_argument('--loop', action='store_true', help='Loop both decks for the entire capture')
    parser.add_argument('--disk', action='store_true', help='Test To disk using a private file handle')
    parser.add_argument('--save', type=Path, help='Keep a copy of the verified MKV')
    parser.add_argument('--session', type=Path, help='Save the linked session and score next to each other')
    parser.add_argument('--photo', type=Path)
    parser.add_argument('--report', type=Path, default=ROOT/'evidence/conductor-live.json')
    options = parser.parse_args()
    if not math.isfinite(options.seconds) or options.seconds < 1:
        parser.error('Use at least one second')
    html = (ROOT/'dist/Carbon-Live.html').read_bytes()
    report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), errors=[], requests=[],
                  offline=True, requestedSeconds=options.seconds, direct=options.disk)
    # Keep both Chromium's private file store and the seekable verifier input
    # in RAM on Linux. Other platforms can explicitly select a RAM TMPDIR.
    ram = Path('/dev/shm')
    parent = ram if ram.is_dir() and shutil.disk_usage(ram).free > 512*2**20 else None
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        os.environ['TMPDIR'] = tmp
        movie, wav = Path(tmp, 'take.mkv'), Path(tmp, 'take.wav')
        with sync_playwright() as pw, pw.chromium.launch(
                executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
            report['chromium'] = browser.version
            page = browser.new_page(offline=True, viewport=dict(width=1470, height=1250))
            page.on('pageerror', lambda e: report['errors'].append(str(e)[:300]))
            page.on('request', lambda r: report['requests'].append(r.url[:120])
                    if r.url != URL and r.url.startswith('http') else None)
            page.route(URL, lambda r: r.fulfill(body=html, content_type='text/html'))
            try:
                score = capture(page, options, report, movie, wav)
            except Exception:
                print('Capture failed', report, page.evaluate('window.mleko?.take?.read()'), flush=True)
                raise
        assert not report['errors'] and not report['requests'], report
        verify(movie, wav, score, report)
        if options.save:
            shutil.copyfile(movie, options.save)
    options.report.parent.mkdir(parents=True, exist_ok=True)
    options.report.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
    print('Verified', report['movie'], flush=True)


if __name__ == '__main__':
    main()
