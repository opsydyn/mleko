"""Compare the strongest saved figure alone with a four-figure repertoire."""
import argparse
import json
from pathlib import Path
import runpy

memory = runpy.run_path(str(Path(__file__).with_name('long-memory.py')))
row, matched_reel = memory['row'], memory['matched_reel']


def attacks(steps):
    return sum(isinstance(s, dict) for s in steps)


def compare(folder):
    def read(name):
        return json.loads((folder / name).read_bytes())

    a, b = read('Countercurrent-A.cues.json'), read('Cues.json')
    left, right = read('Countercurrent-A.take.json'), read('Countercurrent.take.json')
    assert a['history'] == b['history'] == 'Repertoire.history.json'
    assert a['mode'] == b['mode'] == 8
    for key in ['tip', 'source_bar', 'remembered', 'events', 'controls', 'mix',
                'route', 'rate', 'frames', 'wav_gain']:
        assert a[key] == b[key], key
    assert left['monitor'] == right['monitor'] == b['events']
    assert left['moves'] == right['moves'] and len(right['moves']) == b['moves']
    assert left['mix'] == right['mix'] == b['mix']
    sources = b['remembered_set']
    assert [source for source, _ in sources] == [9, 49, 21, 34]
    assert sources[:1] == a['remembered_set'] == [[a['source_bar'], a['remembered']]]

    names = ['idle', 'call', 'answer', 'breakdown', 'peak', 'return']
    variations = ['literal', 'echo', 'glide', 'octave']
    report = dict(levels={}, returns=[], comparison=[])
    cycles = [0] * 4
    for x, y in zip(a['bars'], b['bars'], strict=True):
        for key in ['bar', 'frame', 'style', 'target', 'reason', 'role', 'space_saved', 'notes']:
            assert x[key] == y[key], (y['bar'], key)
        assert x['imported_status'] and y['imported_status']
        assert x['repertoire_status'] == [0] * 4
        bar = y['bar']
        count, slot, role, partner = y['repertoire_status']
        armed, source, votes, quote, total = y['motif_status']
        enabled, kind, _ = y['development_status']
        assert count == 4 and 1 <= slot <= 4
        assert armed == enabled == 1 and source == sources[slot-1][0] and votes == 0
        played = row(right, bar)
        if role:
            assert source == quote and not y['human']
            if role in (1, 2, 4):
                # A pair and the peak each have their own four-turn cycle.
                # Neither a sparse fragment nor a literal return consumes it.
                assert kind == cycles[slot-1] % 4
                if kind == 0:
                    assert played == sources[slot-1][1]
                cycles[slot-1] += 1
            if role == 1:
                response = b['bars'][bar]['repertoire_status']
                assert response[1:3] == [partner, 2] and slot != partner
            elif role == 2:
                assert b['bars'][bar-2]['repertoire_status'][2] == 1
            elif role == 3:
                assert slot == 3 and y['reason'] == 'breakdown'
                assert attacks(played) == 2 and played.count('rest') >= 12
            elif role == 4:
                assert slot == 4 and y['target'] == 'peak_time' and attacks(played) >= 9
            elif role == 5:
                assert slot == 1 and y['reason'] == 'recall' and played == a['remembered']
            report['returns'].append(dict(bar=bar, source=source, role=names[role],
                                          variation=variations[kind], attacks=attacks(played)))
        else:
            assert quote == 0
            if not x['motif_status'][3]:
                assert row(left, bar) == played
        assert total == len(report['returns'])

    # Compare the actual opening exchange, an energetic lift, a sparse
    # breakdown and a later pair from the same two remembered figures.
    assert row(right, 5) == sources[0][1] and row(right, 6) == sources[1][1]
    assert cycles[0] == cycles[1] >= 4 and cycles[3] >= 4
    assert {r['role'] for r in report['returns']} == set(names[1:])
    matched_reel(folder, b, report, takes=('Countercurrent-A', 'Countercurrent'),
                 selected=[5, 9, 17, 33], label='Countercurrent', version='3.60')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    compare(parser.parse_args().folder.resolve())
