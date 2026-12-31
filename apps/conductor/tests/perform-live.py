"""Punch into a running deck, then independently verify the live exports and saved take.

Run python3 -B tests/perform-live.py against the current packed Perform player.
"""

import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
URL = 'https://perform.test/live'
AUDIENCE = os.getenv('AUDIENCE_CHECK') == '1'
TARGET = 'ring.morph'
MOVES = (180, 810, 245, 585, 930)


def download(page, target, selector):
    with page.expect_download(timeout=60000) as event:
        page.click(selector)
    event.value.save_as(target)
    assert target.stat().st_size


def await_player(page):
    page.wait_for_function("""() => window.mleko?.desk && mleko.stage.last &&
        !mleko.take.read().busy && mleko.take.read().safety.available != null""", timeout=65000)
    assert page.evaluate('mleko.take.read().safety.available')


def capture(page, report, folder):
    js, wait = page.evaluate, page.wait_for_function
    page.goto(URL)
    await_player(page)
    assert js("mleko.desk.mode==='perform' && mleko.trace.linked && mleko.take.read().film.enabled")
    assert js("mleko.trace.read().target") == TARGET
    # Hold the operator's monitor still for the entire take. The separate
    # programme renderer must remain animated in the resulting movie.
    page.click('#motion')
    wait('mleko.stage.last.visual.reduced && !mleko.take.read().safety.still')
    if AUDIENCE:
        with page.expect_popup(timeout=12000) as opened:
            page.click('[data-desk-key="audience"] button')
        output = opened.value
        wait('mleko.desk.audience.read().frames>0',timeout=12000)
        assert output.evaluate('document.querySelector("canvas").width===1920 && document.querySelector("canvas").height===1080')
    page.click('[data-desk-key="bar"] button')
    page.click('[data-desk-key="arm"] button')
    wait('mleko.take.read().armed || mleko.take.read().error', timeout=60000)
    armed = js('mleko.take.read()')
    assert armed['bar'] and armed['armed'] and not armed['error'], armed
    assert armed['film']['live']['status'] == 'armed' and not armed['frames'], armed
    report['armed'] = armed['film']['live']['status']
    page.click('#deck0 .hwPlay button')
    wait('mleko.transport.state(0).time>.35')
    # The renderer can be busy during a count-in. Read the transient target
    # inside Chromium instead of relying on a host round trip in the last beat.
    js("""() => {
        window.punch = {countdown: []};
        const poll = setInterval(() => {
            const t = mleko.take.read();
            if(t.error || t.status==='recording') clearInterval(poll);
            if(!t.waiting) return;
            if(t.countdown!==punch.countdown.at(-1)) punch.countdown.push(t.countdown);
            if(t.scheduledFrame==null || punch.frame!=null) return;
            punch.frame=t.scheduledFrame;
            const row=mleko.transport.rowAt(punch.frame/t.sampleRate);
            punch.sourceBeat=mleko.deck(0).grid.beatAt(row.timeA);
            punch.playing=row.playA;
        },5);
    }""")
    page.click('[data-take="record"] button')
    wait("mleko.take.read().status==='recording' || mleko.take.read().error", timeout=14000)
    start = js('mleko.take.read()')
    punch = report['punch'] = js('window.punch')
    assert start['linked'] and not start['error'], start
    assert punch.get('playing') and punch['countdown'][-1] == 1, punch
    assert start['startFrame'] == punch['frame'], (start, punch)
    beat = punch['sourceBeat']
    assert abs(beat-4*round(beat/4)) < .001, punch
    punch['actualFrame'] = start['startFrame']
    print('Next-bar recording', punch, flush=True)

    if AUDIENCE:
        start_count = js('mleko.desk.audience.read().frames')
    for value in MOVES:
        js("""value => {
            const dial=document.getElementById('traceTouch');
            dial.value=value;
            dial.dispatchEvent(new Event('input',{bubbles:true}));
        }""", value)
        page.wait_for_timeout(240)
    wait("""() => {
        const take=mleko.take.read();
        return take.error || take.film.live?.status==='failed' ||
            (take.seconds>=5 && take.committed>0 && take.film.live?.written>0);
    }""", timeout=18000)
    rolling = js('mleko.take.read()')
    report['beforeStop'] = rolling['film']['live']
    report['transport'] = js('mleko.transport.stats')
    report['monitorStill'] = js('mleko.stage.last.visual.reduced')
    assert report['monitorStill'] and rolling['film']['motion'] == 'full', rolling
    assert not rolling['error'] and report['beforeStop']['written'] > 0, rolling
    if AUDIENCE:
        out = js('mleko.desk.audience.read()')
        assert out['open'] and not out['last']['reduced'] and out['frames']>start_count+1
        report['audience']=dict(monitorStill=report['monitorStill'], previewFrames=out['frames']-start_count,
                                seconds=rolling['seconds'], fullMotion=True)
    page.click('[data-take="stop"] button')
    wait("mleko.take.read().error || (mleko.take.read().status==='ready' && !mleko.take.read().busy)",
         timeout=90000)
    take = report['take'] = js('mleko.take.read()')
    js('mleko.transport.pause()')
    if AUDIENCE:
        output.close()
        wait('!mleko.desk.audience.read().open')
    assert take['paired'] and take['id'] and not take['error'] and take['media'] == 'opfs', take
    assert take['moves'] == len(MOVES) and take['startFrame'] == punch['frame'], take
    assert take['film']['motion'] == 'full' and not take['film']['error'], take
    live = take['film']['live']
    assert live['status'] == 'ready' and live['queued'] == 0, live
    count = math.ceil(take['frames']*60/take['sampleRate'])
    assert count == take['film']['frames'] == live['scheduled'] == live['encoded'] == live['written']
    assert 0 < live['beforeStop'] <= count
    print('Live pictures', count, 'drain ms', live['drainMs'], flush=True)

    download(page, folder/'master.wav', '[data-take="wav"] button')
    page.click('[data-desk-key="compose"] button')
    download(page, folder/'public.mkv', '[data-trace-key="movie"] button')
    # Reload against the same origin. OPFS must supply a complete copy of
    # both the printed stereo master and the recorded controller movement.
    page.reload()
    await_player(page)
    assert js("id=>mleko.take.act('recover',id)", take['id']), js('mleko.take.read()')
    reopened = js('mleko.take.read()')
    assert reopened['paired'] and reopened['mode'] == 'recovered' and not reopened['error'], reopened
    assert all(take[k] == reopened[k] for k in ('frames', 'sampleRate', 'moves'))
    level = js('key=>mleko.take.sample(mleko.take.read().frames-1).values[key]', TARGET)
    assert abs(level - MOVES[-1]/1000) < .00001, level
    download(page, folder/'recovered.wav', '[data-take="wav"] button')
    assert (folder/'master.wav').read_bytes() == (folder/'recovered.wav').read_bytes()
    report['recovery'] = dict(frames=reopened['frames'], moves=reopened['moves'],
                              target=TARGET, lastValue=level, exactWav=True)


def verify(folder, report):
    take = report['take']
    movie = folder/'public.mkv'
    rate, frames = take['sampleRate'], take['frames']
    count = take['film']['frames']
    info = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-of', 'json', '-show_packets', '-show_entries',
        'packet=stream_index,pts,duration,size:stream=codec_name,width,height,avg_frame_rate,'
        'sample_rate,channels,time_base', movie]))
    video, audio = info['streams']
    assert (video['width'], video['height'], video['avg_frame_rate']) == (1920, 1080, '60/1')
    assert video['time_base'] == audio['time_base'] == '1/1000000'
    assert (audio['channels'], audio['codec_name'], int(audio['sample_rate'])) == (2, 'pcm_s24le', rate)
    pictures, sounds = ([p for p in info['packets'] if p['stream_index']==k] for k in (0, 1))
    assert len(pictures) == len(sounds) == count
    for i, (picture, sound) in enumerate(zip(pictures, sounds)):
        assert picture['pts'] == round(1e6*i/60)
        end = pictures[i+1]['pts'] if i+1<count else round(1e6*frames/rate)
        assert picture['pts']+picture['duration'] == end
        sample = i*rate//60
        assert sound['pts'] == round(1e6*sample/rate)
        assert int(sound['size']) == 6*(min(frames, (i+1)*rate//60)-sample)
    pcm = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-xerror', '-i', movie, '-map', '0:a',
        '-c:a', 'copy', '-f', 's24le', 'pipe:1'])
    with wave.open(str(folder/'master.wav'), 'rb') as wav:
        assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes()) == (2, 3, rate, frames)
        assert wav.readframes(frames) == pcm and any(pcm)
    thumbnails = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-xerror', '-i', movie, '-map', '0:v',
        '-vf', 'scale=64:36:flags=area', '-pix_fmt', 'gray',
        '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'])
    size = 64*36
    distinct = len({thumbnails[i:i+size] for i in range(0, len(thumbnails), size)})
    assert len(thumbnails) == count*size and distinct > count/2, (count, distinct)
    report['movie'] = dict(width=1920, height=1080, fps=60, codec=video['codec_name'],
                           framesDecoded=count, distinctThumbnails=distinct, timestampsChecked=2*count,
                           exactStereo=True, pcmSHA256=hashlib.sha256(pcm).hexdigest())


def main():
    html = (ROOT/'dist/Carbon-Live.html').read_bytes()
    report = dict(playerSHA256=hashlib.sha256(html).hexdigest(), offline=True, errors=[], remote=[])
    ram = Path('/dev/shm')
    parent = ram if ram.is_dir() and shutil.disk_usage(ram).free > 512*2**20 else None
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        os.environ['TMPDIR'] = tmp
        folder = Path(tmp)
        with sync_playwright() as pw, pw.chromium.launch(
                executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
            report['chromium'] = browser.version
            page = browser.new_page(offline=True, reduced_motion='no-preference',
                                    viewport=dict(width=1280, height=720))
            page.on('pageerror', lambda e: report['errors'].append(str(e)))
            page.on('request', lambda r: report['remote'].append(r.url)
                    if r.url != URL and r.url.startswith('http') else None)
            page.route(URL, lambda r:r.fulfill(body=html,content_type='text/html'))
            try:
                capture(page, report, folder)
            except Exception:
                print(report, page.evaluate('window.mleko?.take?.read()'), flush=True)
                raise
        assert not report['errors'] and not report['remote'], report
        verify(folder, report)
    (ROOT/'evidence').mkdir(exist_ok=True)
    file = 'perform-simultaneous.json' if AUDIENCE else 'perform-live.json'
    (ROOT/'evidence'/file).write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    print('Verified', report['movie'], flush=True)


if __name__ == '__main__':
    main()
