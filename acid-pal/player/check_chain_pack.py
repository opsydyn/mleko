"""Compare a Chain ZIP with the Rust command line without starting an audio device."""
import csv
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import wave
import zipfile

root = Path(__file__).resolve().parents[1]
cli = root / 'target/release/acid-pal'
studio = cli.with_name('acid-pal-studio')


def run(*args):
    subprocess.run(args, check=True, capture_output=True)


def audio(source):
    with wave.open(source, 'rb') as data:
        assert data.getnchannels() == 1 and data.getsampwidth() == 3
        return data.getframerate(), data.readframes(data.getnframes())


def check_stems(z, name, rate, master, frame):
    plan = json.loads(z.read('Stems.json'))
    assert plan['format'] == 'acid-pal/section-stems/1'
    assert name == plan['master'] and rate == plan['rate']
    frames = plan['frames']
    parts = plan['parts']
    assert frames * 3 == len(master) and parts
    assert [p['file'] for p in parts] == [n for n in z.namelist() if n.startswith('Stems/')]
    previous_tail = b''
    boundary = 0
    for i, part in enumerate(parts):
        hz, data = audio(io.BytesIO(z.read(part['file'])))
        assert hz == rate and len(data) == len(master)
        start, end = part['start_frame'], part['end_frame_exclusive']
        assert boundary == start == frame(part['first_bar'] - 1)
        assert start < end == min(frames, frame(part['last_bar']))
        fade = part['fade_in_frames']
        assert fade == (min(round(rate * .002), end - start) if i else 0)
        tail = parts[i + 1]['fade_in_frames'] if i + 1 < len(parts) else 0
        assert not data[:3*start].strip(b'\0')
        assert not data[3*(end+tail):].strip(b'\0')
        assert data[3*(start+fade):3*end] == master[3*(start+fade):3*end]
        assert len(previous_tail) == 3*fade
        for j in range(0, 3*fade, 3):
            pos = start*3+j
            a, b, expected = (int.from_bytes(block[offset:offset+3], 'little', signed=True)
                              for block, offset in [(previous_tail,j),(data,pos),(master,pos)])
            assert a + b == expected
            assert min(0, expected) <= b <= max(0, expected)
        previous_tail = data[3*end:3*(end+tail)]
        boundary = end
    assert boundary == frames and not previous_tail
    print(len(parts), 'aligned stems. Sum matches all', frames, 'signed 24-bit samples.')


def check_live(z, d, score, name, rate, master, frame):
    live = json.loads(z.read('Live.json'))
    assert live['master'] == name and live['rate'] == rate and live['ppqn'] == 4800
    assert live['bpm'] == json.loads(score.read_text())['bpm']
    edge = round(rate * .002)
    assert live['edge'] == edge
    prev = 0
    for i, part in enumerate(live['clips']):
        first, last = part['first'], part['last']
        start, end = frame(first - 1), frame(last)
        assert prev == start == part['start'] and end-start == part['frames']
        hz, data = audio(io.BytesIO(z.read(part['file']+'.wav')))
        assert hz == rate and len(data) == (end-start)*3
        assert data[:3] == data[-3:] == bytes(3)
        assert data[edge*3:-edge*3] == master[(start+edge)*3:(end-edge)*3]
        local, midi = d/f'part-{i}.json', d/f'part-{i}.mid'
        run(cli, 'clip', score, local, '--first', str(first), '--last', str(last))
        run(cli, 'midi', 'export', local, midi, '--channel', '1')
        assert midi.read_bytes() == z.read(part['file']+'.mid')
        assert part['ticks'] == (last-first+1)*19200
        prev = end
    assert prev*3 == len(master)
    print(len(live['clips']), 'section clips match between tapers and all local MIDI matches Rust.')


def check(path):
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(path) as z:
        d = Path(tmp)
        score = d / 'score.json'
        clip = json.loads(z.read('Range.json')) if 'Range.json' in z.namelist() else None
        prefix = 'Loop' if clip else 'Chain'
        score.write_bytes(z.read(prefix+'.json'))
        song = json.loads(score.read_text())
        run(cli, 'check', score)
        run(cli, 'midi', 'export', score, d/'score.mid', '--channel', '1')
        assert (d/'score.mid').read_bytes() == z.read(prefix+'.mid')
        out = d/'reference.wav'
        if clip:
            is_take = clip['source']=='take'
            source = d/'original.json'
            source.write_bytes(z.read('Source.take.json' if is_take else 'Source.json'))
            if is_take:
                run(studio, '--render-take', source, out)
            else:
                run(cli, 'render', source, out, '--evolution')
            name = 'Loop.wav'
        elif 'Performance.take.json' in z.namelist():
            take = d / 'take.json'
            take.write_bytes(z.read('Performance.take.json'))
            assert json.loads(take.read_text())['score'] == song
            run(studio, '--render-take', take, out)
            name = 'Performance.wav'
        else:
            run(cli, 'render', score, out, '--evolution')
            name = 'Chain.wav'
        hz, captured = audio(io.BytesIO(z.read(name)))
        rate, rendered = audio(str(out))
        offset = 0
        frame = lambda i: (i*rate*240+song['bpm']//2)//song['bpm']
        if clip:
            offset = clip['first_bar']-1
            start, end = frame(offset), frame(clip['last_bar'])
            assert (start,end)==(clip['start_frame'],clip['end_frame_exclusive'])
            assert clip['frames']==end-start and clip['rate']==rate
            rendered = rendered[3*start:3*end]
        assert rate == hz and len(captured) == len(rendered)
        order = [b['pattern'] for b in song['performance']] if 'performance' in song else list(range(1,len(song['patterns'])+1))
        markers = list(csv.DictReader(io.StringIO(z.read('Bars.csv').decode())))
        assert [int(row['pattern']) for row in markers] == order
        beat = lambda i: frame(offset+i)-frame(offset)
        for i, row in enumerate(markers):
            assert int(row['rate']) == rate and int(row['bar']) == i+1
            assert int(row['start_frame']) == beat(i) and int(row['end_frame_exclusive']) == beat(i+1)
            assert int(row['recorded_frames']) == max(0,min(len(captured)//3,beat(i+1))-beat(i))
        print(Path(path).name, len(order), 'bars,', rate, 'Hz,', len(captured)//3, 'frames, MIDI and bar markers matched.')
        if clip:
            edge = clip['edge_frames']
            assert edge == round(rate*0.002)
            assert captured[:3] == captured[-3:] == bytes(3)
            assert captured[3*edge:-3*edge] == rendered[3*edge:-3*edge]
            print('Source PCM identical between the two 2 ms tapers. Both endpoints zero.')
            return
        if rendered != captured:
            def sample(raw, i):
                return int.from_bytes(raw[i:i+3], 'little', signed=True)
            diff = [abs(sample(rendered,i)-sample(captured,i)) for i in range(0,len(captured),3)
                    if rendered[i:i+3]!=captured[i:i+3]]
            print('Differing PCM samples',len(diff),'maximum difference in 24-bit units',max(diff))
        assert captured == rendered, 'PCM difference'
        print('24-bit PCM matched byte for byte.')
        if 'Stems.json' in z.namelist():
            check_stems(z, name, hz, captured, frame)
        if 'Live.json' in z.namelist():
            check_live(z, d, score, name, hz, captured, frame)


if __name__ == '__main__':
    for path in sys.argv[1:]:
        check(path)
