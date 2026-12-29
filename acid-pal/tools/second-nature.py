"""Check the literal and developed performances and print a matched A/B."""
import argparse
import json
from pathlib import Path
import runpy

memory = runpy.run_path(str(Path(__file__).with_name('long-memory.py')))
row, matched_reel = memory['row'], memory['matched_reel']


def compare(folder):
    def read(name):
        return json.loads((folder / name).read_bytes())

    literal, developed = read('Literal.cues.json'), read('Cues.json')
    before, after = read('Literal.take.json'), read('Second-Nature.take.json')
    assert literal['mode'] == 6 and developed['mode'] == 8
    for key in ['events', 'controls', 'mix', 'route', 'rate', 'frames', 'wav_gain']:
        assert literal[key] == developed[key], key
    assert before['monitor'] == after['monitor'] == developed['events']
    assert before['moves'] == after['moves'] and len(after['moves']) == developed['moves']
    assert before['mix'] == after['mix'] == developed['mix']

    expected = {25: 'echo', 41: 'glide', 49: 'octave'}
    report = dict(levels={}, returns=[], variations=[], comparison=[])
    hook = row(before, 9)
    for a, b in zip(literal['bars'], developed['bars'], strict=True):
        for key in ['bar', 'frame', 'role', 'style', 'target', 'reason', 'space_saved', 'motif_status']:
            assert a[key] == b[key], (b['bar'], key)
        bar = b['bar']
        assert a['development_status'] == [0, 0, 0]
        enabled, kind, total = b['development_status']
        assert enabled == 1
        old, new = row(before, bar), row(after, bar)
        quote = b['motif_status'][3]
        if quote:
            assert b['motif_status'][1:4] == [2, 3, 2] and old == hook
            report['returns'].append(bar)
        if bar in expected:
            assert quote and kind == len(report['variations']) + 1
            assert old[:3] == new[:3] and old != new
            steps = [i for i, (x, y) in enumerate(zip(old, new, strict=True), 1) if x != y]
            # Check the performed notes independently of the mode readout.
            if bar == 25:
                assert steps == [7, 12]
                for source, echo in [(5, 7), (9, 12)]:
                    assert old[echo-1] == 'rest'
                    assert new[echo-1]['note']['pitch'] == old[source-1]['note']['pitch']
            elif bar == 41:
                assert steps == [12, 13, 14]
                assert new[11]['note']['slide'] and new[12] == 'tie'
                assert new[11]['note']['pitch'] - 12 == new[13]['note']['pitch'] == old[13]['note']['pitch']
            elif bar == 49:
                assert steps == [5, 8, 9, 14]
                for i in steps:
                    assert new[i-1]['note']['pitch'] == old[i-1]['note']['pitch'] + 12
            report['variations'].append(dict(bar=bar, kind=expected[bar], changed_steps=steps))
        else:
            assert kind == 0 and old == new
        assert total == len(report['variations'])
    assert report['returns'] == [9, 25, 41, 49, 65]
    matched_reel(folder, developed, report, takes=('Literal', 'Second-Nature'),
                 selected=expected, label='Develop', version='3.58')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    compare(parser.parse_args().folder.resolve())
