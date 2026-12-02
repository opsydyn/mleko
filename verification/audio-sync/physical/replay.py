"""Reproduce the two physical trials from their retained C920 measurements. Uses only Python's standard library."""

from bisect import bisect_left
from hashlib import sha256
import json
from pathlib import Path
from statistics import median
from typing import NamedTuple


HERE = Path(__file__).resolve().parent
GRID_SECONDS = 0.016
# Trial start estimates from the acquisition and stimulus launch clocks. The fit searches
# +/- 700 ms on each sensor independently before measuring any sound-to-light offsets.
TRIAL_STARTS = {"file": 13.17, "line": 56.32}


def check(label, actual, expected):
    if actual != expected:
        raise ValueError(f"{label} differs from the retained evidence")


class Edge(NamedTuple):
    low: float
    high: float
    rise: float


def samples(times, levels, start, end):
    return levels[bisect_left(times, start):bisect_left(times, end)]


def locate_train(times, levels, pulses, approximate_start):
    """Locate the irregular pulse pattern by its median rise over nearby background."""
    pulse_steps = [round(t / GRID_SECONDS) for t in pulses]
    first = round((approximate_start - 0.7) / GRID_SECONDS)
    last = round((approximate_start + 0.7) / GRID_SECONDS)
    contrast = {}
    for step in range(first + min(pulse_steps), last + max(pulse_steps) + 1):
        t = step * GRID_SECONDS
        before = samples(times, levels, t - 0.14, t - 0.02)
        during = samples(times, levels, t + 0.02, t + 0.11)
        contrast[step] = median(during) - median(before)

    def score(shift):
        return median(contrast[shift + step] for step in pulse_steps)

    best = max(range(first, last + 1), key=score)
    return best * GRID_SECONDS, round(score(best), 2)


def find_edges(times, levels, pulses, anchor, *, optical, tolerance=0.085):
    edges, rejected = {}, {}
    for number, pulse in enumerate(pulses, 1):
        t = anchor + pulse
        before = samples(times, levels, t - 0.17, t - 0.054)
        during = samples(times, levels, t + 0.025, t + 0.103)
        if min(len(before), len(during)) < 2:
            rejected[number] = "incomplete signal window"
            continue
        floor, plateau = median(before), median(during)
        rise = plateau - floor
        noise = median(abs(v - floor) for v in before)
        minimum = max(3.0 if optical else 5.0, 2.5 * noise)
        if rise < minimum:
            rejected[number] = f"pulse contrast {rise:.1f} below {minimum:.1f}"
            continue
        gate = floor + rise / 2 if optical else max(floor + 3.3, plateau - 7)
        first = max(4, bisect_left(times, t - tolerance))
        end = min(len(times) - 4, bisect_left(times, t + tolerance))
        for idx in range(first, end):
            if not levels[idx - 1] < gate <= levels[idx]:
                continue
            if optical:
                low, high = times[idx - 1], times[idx]
                if levels[idx + 1] < gate or high - low > 0.075:
                    continue
            else:
                low, high = times[idx], times[idx] + 0.004
                if sum(v >= gate for v in levels[idx:idx + 4]) < 3:
                    continue
                if median(levels[idx - 4:idx]) > gate:
                    continue
            edges[number] = Edge(low, high, round(rise, 2))
            break
        else:
            rejected[number] = "no sustained rising edge in arrival window"
    return edges, rejected


def pair(number, sound, light):
    low = (light.low - sound.high) * 1000
    high = (light.high - sound.low) * 1000
    return {
        "pulse": number,
        "time": round(sound.low, 6),
        "acoustic_bracket_s": [round(sound.low, 6), round(sound.high, 6)],
        "optical_bracket_s": [round(light.low, 6), round(light.high, 6)],
        "lower_ms": round(low, 3),
        "mid_ms": round((low + high) / 2, 3),
        "upper_ms": round(high, 3),
        "audio_rise_db": sound.rise,
        "optical_rise": light.rise,
    }


def replay(pulses, sound, light, start):
    acoustic_start, acoustic_rise = locate_train(*sound, pulses, start)
    optical_start, optical_rise = locate_train(*light, pulses, start)
    optical, lost_light = find_edges(*light, pulses, optical_start, optical=True)
    candidates, _ = find_edges(*sound, pulses, acoustic_start, optical=False)

    # Broad acoustic gates can include unrelated room noise. Find the largest set
    # of arrivals agreeing within 12 ms, then resolve edges within 16 ms of that clock.
    offsets = [(edge.low + edge.high) / 2 - pulses[i - 1] for i, edge in candidates.items()]
    cluster = max(([x for x in offsets if abs(x - c) <= 0.012] for c in offsets), key=len, default=[])
    if len(cluster) < 8:
        raise ValueError("Insufficient acoustic consensus in the fixture train")
    anchor = median(cluster)
    acoustic, lost_sound = find_edges(*sound, pulses, anchor, optical=False, tolerance=0.016)

    pairs = [pair(i, acoustic[i], optical[i]) for i in sorted(acoustic.keys() & optical.keys())]
    discarded = [
        {"pulse": i, "sound_reason": lost_sound.get(i), "light_reason": lost_light.get(i)}
        for i in range(1, len(pulses) + 1) if i in lost_sound or i in lost_light
    ]
    bounds = [round(median(p[k] for p in pairs), 3) for k in ("lower_ms", "mid_ms", "upper_ms")]
    return {
        "pairs": pairs, "discarded": discarded, "paired": len(pairs),
        "acoustic_edges": len(acoustic), "optical_edges": len(optical),
        "acoustic_anchor_seconds": round(anchor, 6), "initial_consensus": len(cluster),
        "raw_ms_low_mid_high": bounds,
        "raw_midpoint_mad_ms": round(median(abs(p["mid_ms"] - bounds[1]) for p in pairs), 3),
        "medianTrainMatchedOpticalIncreaseLuma": optical_rise,
        "medianTrainMatchedAcousticIncreaseDb": acoustic_rise,
    }


def main():
    observations = json.loads((HERE.parent / "physical-observations.json").read_bytes())
    capture_bytes = (HERE / "capture.json").read_bytes()
    check("Capture hash", sha256(capture_bytes).hexdigest(), observations["capture"]["numericAcquisitionSha256"])
    check("Marker hash", sha256((HERE / "marker.milk").read_bytes()).hexdigest(), observations["physicalMarker"]["presetSha256"])
    capture = json.loads(capture_bytes)
    sound = tuple(zip(*capture["sound"]))
    light = tuple(zip(*capture["light"]))
    check("Acoustic windows and optical frames", (len(sound[0]), len(light[0])), (44001, 5269))

    manifest = json.loads((HERE / "pulses.json").read_bytes())
    digest = sha256((HERE / "pulses.mp3").read_bytes()).hexdigest()
    check("Stimulus hash", digest, manifest["sha256"])
    pulses = manifest["pulseTimesSeconds"]
    check("Stimulus length", len(pulses), 30)
    for route, start in TRIAL_STARTS.items():
        expected = observations["routes"][route]
        check(f"{route} stimulus hash", digest, expected["stimulus_sha256"])
        result = replay(pulses, sound, light, start)
        for field, value in result.items():
            check(f"{route}.{field}", value, expected[field])
        low, midpoint, high = result["raw_ms_low_mid_high"]
        print(f"{route}: {result['paired']}/{len(pulses)} clean pairs, "
              f"observed median {midpoint:.3f} ms [{low:.3f}, {high:.3f}]")

    reference = samples(*light, 100, 150)
    check("Reference frame count", len(reference), observations["reference"]["interiorFrames"])
    check("Reference brightness", [round(min(reference), 2), round(max(reference), 2)],
          observations["reference"]["opticalLumaMinMaxDuringInterior"])
    check("Recorder bias", observations["cameraBiasCorrectionMs"], None)
    print("Verified 44,001 acoustic windows and 5,269 optical frames. Recorder timing bias is unresolved.")


if __name__ == "__main__":
    main()
