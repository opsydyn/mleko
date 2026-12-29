"""Check the live MIDI demo and isolate the same call under two rhythmic histories."""
import argparse
import json
import math
from pathlib import Path
import runpy
import subprocess
import wave

reel = runpy.run_path(str(Path(__file__).with_name('jam-reel.py')))
measure, write = reel['measure'], reel['write']


def comparison(folder):
    cues = json.loads((folder/'Cues.json').read_bytes())
    score = json.loads((folder/'Midi-Exchange.take.json').read_bytes())['score']
    bars = cues['bars']
    source = folder/'Midi-Exchange.wav'
    with wave.open(str(source)) as wav:
        assert wav.getframerate() == cues['rate'] == 48000 and wav.getsampwidth() == 3
        assert wav.getnchannels() == 1 and wav.getnframes() == cues['frames']
        raw = wav.readframes(wav.getnframes())

    def row(bar):
        return score['patterns'][score['performance'][bar - 1]['pattern'] - 1]['steps']

    def attacks(bar):
        return [i+1 for i, s in enumerate(row(bar)) if isinstance(s, dict)]

    assert row(6) == row(26) and row(7) != row(27)
    assert bars[6]['target'] == bars[26]['target'] == 'psychedelic'
    assert all(b['role'] != 'skipped' for b in bars)
    stats = dict(levels=measure(source), calls=sum(b['role']=='call' for b in bars),
                 answers=sum(b['role']=='response' for b in bars), events=len(cues['events']))
    assert stats['levels']['dbtp'] <= -1
    # Compare the two passages in context. Keep each call and reply together
    # with just one constant gain adjustment and 2 ms fades at the outer edges.
    clips = []
    for n in [6, 26]:
        a, b = bars[n-1]['frame']*3, bars[n+1]['frame']*3
        pcm = [int.from_bytes(raw[p:p+3], 'little', signed=True) for p in range(a,b,3)]
        for i in range(96):
            pcm[i] = round(pcm[i]*i/95)
            pcm[-1-i] = round(pcm[-1-i]*i/95)
        path = folder/f'Bars-{n:02}-{n+1:02}.wav'
        write(path, b''.join(v.to_bytes(3, 'little', signed=True) for v in pcm))
        clips.append((n, path, pcm, measure(path)))
    target = math.floor(10*min(-23, *(m['lufs']-m['dbtp']-1.5 for _,_,_,m in clips)))/10
    result = bytearray()
    stats['comparison'] = []
    for n,path,pcm,m in clips:
        gain = target - m['lufs']
        factor = 10**(gain/20)
        part = b''.join(round(v*factor).to_bytes(3,'little',signed=True) for v in pcm)
        write(path, part)
        measured = measure(path)
        assert measured['dbtp'] <= -1 and abs(target-measured['lufs']) <= 0.12
        stats['comparison'].append(dict(bar=n, seconds=len(result)/144000, style=bars[n]['style'],
            attack_steps=attacks(n+1), gain_db=gain, levels=measured))
        if not result:
            part += bytes(3*12000)
        result.extend(part)
    write(folder/'Same-Call.wav', result)
    out = json.dumps(stats, indent=2)+'\n'
    (folder/'Listening.json').write_text(out)
    print(out)
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',source,'-af','pan=mono|c0=c0',
                    '-ac','1','-c:a','libmp3lame','-b:a','192k','-metadata','title=MIDI Exchange',
                    '-metadata','album=ACID PAL 3.54',folder/'MIDI Exchange.mp3'],check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    comparison(parser.parse_args().folder.resolve())
