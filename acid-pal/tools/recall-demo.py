"""Exercise musical memory through the local MCP protocol on a disposable take."""
import argparse
import json
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import wave

demo = runpy.run_path(str(Path(__file__).with_name('jam-demo.py')))


def reel(folder):
    audio = runpy.run_path(str(Path(__file__).with_name('jam-reel.py')))
    levels, pcm = {}, bytearray()
    for side in 'AB':
        path = folder/f'{side}.wav'
        original = audio['measure'](path)
        gain = -23 - original['lufs']
        matched = folder/f'{side}-matched.wav'
        for _ in range(3):
            subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-y', '-i', path,
                            '-af', f'volume={gain}dB', '-c:a', 'pcm_s24le', matched], check=True)
            measured = audio['measure'](matched)
            if abs(measured['lufs']+23) < .05:
                break
            gain += -23 - measured['lufs']
        assert abs(measured['lufs']+23) < .05 and measured['dbtp'] <= -1.4
        if pcm:
            pcm.extend(bytes(24000*3))
        levels[side] = dict(start_seconds=len(pcm)/144000, gain_db=gain, **measured)
        with wave.open(str(matched)) as src:
            assert (src.getframerate(),src.getnchannels(),src.getsampwidth()) == (48000,1,3)
            pcm.extend(src.readframes(src.getnframes()))
    audio['write'](folder/'Callback-AB.wav', pcm)
    return levels


def inspect(source, folder, pal):
    folder.mkdir(mode=0o700)

    def cli(*args):
        return subprocess.check_output([pal, *map(str, args)])

    with tempfile.TemporaryDirectory() as work:
        song = Path(work)/'song'
        cli('history', song, 'init', source)
        query = dict(first=21, last=22, respond_to=16, performance=True, memory=True)
        with demo['session'](song, pal) as call:
            before = call('jam_history')
            answer = call('jam_context', **query)['result']['response']
            assert 'jam_memory' not in call('jam_context', **dict(query, memory=False))['result']['response']
            packed = call('jam_context', **dict(query, first=17, last=20))['result']['response']
            assert not packed['jam_memory']['offered']
            falling = call('jam_context', **dict(query, respond_to=20))['result']['response']
            assert falling['live_direction']['role'] == 'Release'
        with demo['session'](song, pal) as call:
            assert answer == call('jam_context', **query)['result']['response']
            direction = answer['live_direction']
            assert direction['role'] == 'Callback' and not direction['wait']
            memory = answer['jam_memory']
            hook = memory['callback']
            assert hook['heard_in'] == [6, 9, 11] and hook['bar'] == 22
            assert memory['tension'] == [[1,55],[5,100],[9,129],[13,50]]
            pins = dict(head=before['head'], tip=before['tip'], first=21, last=22)
            plan = direction['plan']
            assert len(plan['edits']) == 3 and plan['target'] == [None]*5
            heard = call('jam_rehearse', **pins, plan=plan)['result']['plans'][0]
            assert heard['live_notes']
            sent = call('jam_submit', **pins, plans=[plan], batch_id='callback')['result']
            assert sent['status'] == 'awaiting_human_review'
            assert before == call('jam_history')
        bundle = folder/'Callback.history.json'
        shutil.copyfile(sent['file'], bundle)
        project = Path(work)/'review'
        cli('history', project, 'import', bundle)
        for label, args in [('A', []), ('B', ['--candidate', sent['plans'][0]['proposal']])]:
            path = Path(work)/f'{label}.json'
            cli('history', project, 'export', path, *args)
            clip = folder/f'{label}.json'
            cli('clip', '--first', 19, '--last', 23, path, clip)
            cli('render', '--evolution', clip, folder/f'{label}.wav')
        a, b = [(folder/f'{label}.wav').read_bytes() for label in 'AB']
        assert len(a) == len(b) and a != b
        assert a[:3*76800*3] == b[:3*76800*3]
        (folder/'Recall.json').write_text(json.dumps(dict(memory=memory,
            direction=direction, rehearsal=heard, levels=reel(folder)), indent=2))
        print(hook)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--pal', type=Path, default=demo['PAL'])
    args = parser.parse_args()
    inspect(args.source.resolve(), args.folder.resolve(), args.pal.resolve())
