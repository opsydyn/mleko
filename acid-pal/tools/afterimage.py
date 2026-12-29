"""Verify two remembered preferences and render their matched Afterimage reel."""
import argparse
import json
from pathlib import Path
import runpy

memory = runpy.run_path(str(Path(__file__).with_name('long-memory.py')))
row, matched_reel = memory['row'], memory['matched_reel']


def compare(folder):
    def read(name):
        return json.loads((folder / name).read_bytes())

    a, b = read('Afterimage-A.cues.json'), read('Cues.json')
    left, right = read('Afterimage-A.take.json'), read('Afterimage.take.json')
    assert (a['history'], b['history']) == ('A.history.json', 'B.history.json')
    assert a['source_bar'] == b['source_bar'] == 41
    assert a['tip'] != b['tip'] and a['remembered'] != b['remembered']
    assert a['mode'] == b['mode'] == 8
    for key in ['events', 'controls', 'mix', 'route', 'rate', 'frames', 'wav_gain']:
        assert a[key] == b[key], key
    assert left['monitor'] == right['monitor'] == b['events']
    assert left['moves'] == right['moves'] and len(right['moves']) == b['moves']
    assert left['mix'] == right['mix'] == b['mix']

    expected = {9: 0, 17: 1, 25: 2, 33: 3, 41: 0, 49: 0, 57: 1}
    names = ['literal', 'echo', 'glide', 'octave']
    report = dict(levels={}, returns=[], comparison=[])
    variations = 0
    for x, y in zip(a['bars'], b['bars'], strict=True):
        for key in x.keys() - {'played_pattern'}:
            assert x[key] == y[key], (y['bar'], key)
        bar = y['bar']
        armed, source, votes, quote, total = y['motif_status']
        enabled, kind, count = y['development_status']
        assert armed == enabled == 1
        assert y['imported_status'] == (bar < 45)
        assert (source, votes) == ((41, 0) if bar < 45 else (42, 2))
        l, r = row(left, bar), row(right, bar)
        changed = [i for i, (u, v) in enumerate(zip(l, r, strict=True), 1) if u != v]
        if bar in expected:
            assert quote == source and kind == expected[bar]
            if bar < 45:
                assert changed and l[:3] == r[:3] == a['remembered'][:3]
                if kind == 0:
                    assert l == a['remembered'] and r == b['remembered']
                else:
                    assert l != a['remembered'] and r != b['remembered']
            else:
                assert not changed and l != a['remembered'] and r != b['remembered']
            variations += int(kind != 0)
            report['returns'].append(dict(bar=bar, source=source, kind=names[kind],
                                          imported=y['imported_status'], changed_steps=changed))
        else:
            assert not quote and not kind and not changed
        assert total == len(report['returns']) and count == variations

    # The new human hook is repeated an octave higher, with new accents.
    # Both runs must converge on the lower first statement at the next opening.
    def call(bar):
        start, end = (b['bars'][i]['frame'] for i in [bar-1, bar])
        return [e['pitch'] for e in b['events'] if start <= e['frame'] < end and e['status'] == 0x90]

    hook = [s['note']['pitch'] for s in row(right, 49) if isinstance(s, dict)]
    assert len(hook) == 8 and hook == call(42) == [p - 12 for p in call(44)]
    assert row(right, 57) != row(right, 49)
    matched_reel(folder, b, report, takes=('Afterimage-A', 'Afterimage'),
                 selected=[9, 17, 25, 33], label='Afterimage', version='3.59')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    compare(parser.parse_args().folder.resolve())
