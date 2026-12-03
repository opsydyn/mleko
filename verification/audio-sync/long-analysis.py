"""Summarize the long-browser capture using the Python standard library."""

import argparse
import json
import math
from bisect import bisect_left, bisect_right
from collections import Counter
from itertools import accumulate
from pathlib import Path
from statistics import mean, median


def rounded(value):
    return round(value, 4) if value is not None else None


def quantiles(values):
    if not values:
        return None
    ordered = sorted(values)
    ranks = (("min", 0), ("p50", 0.50), ("p95", 0.95), ("p99", 0.99), ("max", 1))
    return {
        name: rounded(ordered[max(0, math.ceil(len(ordered) * rank) - 1)])
        for name, rank in ranks
    }


def slope(points):
    """Least-squares slope of (elapsed minutes, offset in milliseconds)."""
    if len(points) < 2:
        return None
    xmean, ymean = map(mean, zip(*points))
    numerator = sum((x - xmean) * (y - ymean) for x, y in points)
    denominator = sum((x - xmean) ** 2 for x, _ in points)
    return numerator / denominator


def onset_pairs(audio, visuals):
    """Pair a single GPU-verified rising edge within 250 ms on either side."""
    pairs = []
    unused = set(range(len(visuals)))
    for onset in audio:
        left = bisect_left(visuals, onset - 0.25)
        right = bisect_right(visuals, onset + 0.25)
        if right - left == 1 and left in unused:
            unused.remove(left)
            pairs.append((onset, (visuals[left] - onset) * 1000))
    return pairs, len(unused)


def refresh_periods(milliseconds):
    # Round the number of 60 Hz periods to nearest, matching the short JS probe.
    return math.floor(milliseconds * 60 / 1000 + 0.5)


def frame_stats(frames, read_frames):
    intervals = [ms for _, _, ms in frames]
    periods = [refresh_periods(ms) for ms in intervals]
    return {
        "intervals": len(intervals),
        "ms": quantiles(intervals),
        "twoRefresh": periods.count(2),
        "threeOrMoreRefresh": sum(value >= 3 for value in periods),
        "in33p2To33p5Ms": sum(33.2 <= ms <= 33.5 for ms in intervals),
        "estimatedMissedRefreshes": sum(max(0, value - 1) for value in periods),
        "longAfterObserverReadback": sum(
            ms >= 25 and index - 1 in read_frames for index, _, ms in frames
        ),
    }


def minute_stats(points, frames, read_frames, duration):
    # The scheduling poll may overrun the requested length slightly. Include those
    # samples in the last minute rather than creating a tiny eleventh segment.
    count = max(1, round(duration / 60))
    minutes = []
    for minute in range(count):
        end = math.inf if minute == count - 1 else minute + 1
        group = [(t, ms) for t, ms in points if minute <= t < end]
        cadence = [frame for frame in frames if minute <= frame[1] / 60 < end]
        minutes.append({
            "minute": minute + 1,
            "matched": len(group),
            "medianMinute": rounded(median(t for t, _ in group)) if group else None,
            "offsetMs": quantiles([ms for _, ms in group]),
            "cadence": frame_stats(cadence, read_frames),
        })
    return minutes


def report_route(raw, route=None):
    reads = raw["readbacks"]
    if raw["errors"] or raw["skippedReadbacks"] or any(p["red"] is None for p in reads):
        raise ValueError("An incomplete GPU readback needs investigation")
    mismatches = sum(p["expected"] != (p["red"] >= 128) for p in reads)
    if mismatches:
        raise ValueError(f"{mismatches} marker predictions disagree with rendered pixels")
    graph = raw["graph"]
    if (graph["width"], graph["height"]) != (1920, 1080) or (graph.get("renderPasses") != 19 if route in ("dj", "dj-disco") else graph["pipelines"] != 8):
        raise ValueError("Wrong resolution or missing blur stages")
    if raw["state"] != "visible":
        raise ValueError("The test page was backgrounded")

    # The copy returns asynchronously. Use the submission stamp from that frame.
    bright_edges = [p for p in reads if p["edge"] and p["red"] >= 128]
    audio = raw["audio"]
    pairs, unused = onset_pairs(audio, [p["audioTime"] for p in bright_edges])
    reference = raw["audioStart"]
    points = [((a - reference) / 60, ms) for a, ms in pairs]
    steady = [(t, ms) for t, ms in points if t >= 0.5]
    read_delay = [(p["readyAudioTime"] - p["audioTime"]) * 1000 for p in bright_edges]

    intervals = [value / 10 for value in raw["intervalTenthsMs"]]
    frame_times = ((raw["firstFrameMs"] + v) / 1000 for v in accumulate(intervals))
    frames = [
        (index, sec, ms)
        for index, (sec, ms) in enumerate(zip(frame_times, intervals), 1)
    ]
    read_frames = {p["n"] for p in reads}
    minutes = minute_stats(points, frames, read_frames, raw["duration"])
    bin_points = [(m["medianMinute"], m["offsetMs"]["p50"]) for m in minutes if m["matched"]]
    slopes = [
        (v - u) / (b - a)
        for i, (a, u) in enumerate(bin_points)
        for b, v in bin_points[i + 1:]
    ]
    first, last = minutes[0]["offsetMs"], minutes[-1]["offsetMs"]
    return {
        "wallDurationSec": rounded(raw["duration"]),
        "observedGraphSeconds": rounded(sum(intervals) / 1000),
        "sampleRate": raw["sampleRate"],
        "sink": raw["sink"],
        "adapter": raw["adapter"],
        "graph": graph,
        "audioOnsets": len(audio),
        "brightEdges": len(bright_edges),
        "matched": len(pairs),
        "unmatchedAudio": len(audio) - len(pairs),
        "unmatchedVideo": unused,
        "offsetMs": quantiles([ms for _, ms in points]),
        "offsetFirst30sMs": quantiles([ms for t, ms in points if t < 0.5]),
        "offsetAfter30sMs": quantiles([ms for _, ms in steady]),
        "leastSquaresMsPerMinute": rounded(slope(points)),
        "steadyLeastSquaresMsPerMinute": rounded(slope(steady)),
        "medianPairwiseMinuteSlopeMsPerMinute": rounded(median(slopes)) if slopes else None,
        "lastMinusFirstMinuteMedianMs": rounded(last["p50"] - first["p50"]) if first and last else None,
        "cadence": frame_stats(frames, read_frames),
        "cadenceFirst30s": frame_stats([f for f in frames if f[1] < 30], read_frames),
        "cadenceAfter30s": frame_stats([f for f in frames if f[1] >= 30], read_frames),
        "pixelReadbacks": len(reads),
        "pixelLevels": dict(Counter(p["red"] for p in reads)),
        "pixelMismatches": mismatches,
        "readbackCompletionAfterSubmitMs": quantiles(read_delay),
        "minutes": minutes,
        "longFrames": [
            {"frame": index, "endSec": rounded(t), "ms": ms, "afterReadback": index - 1 in read_frames}
            for index, t, ms in frames if ms >= 25
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    raw = json.loads(args.capture.read_text())
    summary = {key: value for key, value in raw.items() if key != "routes"}
    summary["routes"] = {key: report_route(value, key) for key, value in raw["routes"].items()}
    args.output.write_text(json.dumps(summary, indent=2) + "\n")
