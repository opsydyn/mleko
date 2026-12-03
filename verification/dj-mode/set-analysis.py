"""Report the ten-minute steady mix separately from the performance with deck changes."""
import importlib.util
import json
import sys
from itertools import accumulate
from pathlib import Path

module = Path(__file__).resolve().parents[1] / "audio-sync" / "long-analysis.py"
spec = importlib.util.spec_from_file_location("audio_analysis", module)
analysis = importlib.util.module_from_spec(spec)
spec.loader.exec_module(analysis)

data = json.loads(Path(sys.argv[1]).read_text())
run = data["routes"]["dj-set"]
if (run["pageErrors"] or run["errors"] or run["skippedReadbacks"]
        or any(r["red"] is None for r in run["readbacks"])):
    raise ValueError("Incomplete browser capture")
if (run["graph"]["width"], run["graph"]["height"]) != (1920, 1080):
    raise ValueError("Unexpected size")
if run["state"] != "visible" or run["sink"] != "none":
    raise ValueError("Unexpected browser route")
intervals = run["intervalTenthsMs"]
times = [run["firstFrameMs"]] + [run["firstFrameMs"] + delta / 10 for delta in accumulate(intervals)]
# Rapid-swap diagnostics deliberately have no ten-minute steady window.
def steady_window():
    cut = next((i for i, t in enumerate(times) if t >= 600_000), len(times))
    first = {**run, "intervalTenthsMs": intervals[:cut-1], "duration": 600,
             "audio": [t for t in run["audio"] if t < run["audioStart"] + 600],
             "readbacks": [r for r in run["readbacks"] if r["n"] < cut]}
    # The full-set graph includes the work of warming replacement presets.
    first["graph"] = {**first["graph"], "tick":cut}
    return analysis.report_route(first, "dj")


frames = [(i+1,t/1000,delta/10) for i,(t,delta) in enumerate(zip(times[1:],intervals))]
observed_reads = {r["n"] for r in run["readbacks"]}
minute_counts=[]
for minute in range(round(run["duration"]/60)):
    start = run["audioStart"] + minute*60
    minute_counts.append(sum(start <= p < start+60 for p in run["audio"]))
summary = {"fullSet":{"seconds":run["duration"],"frames":len(times),
                      "cadence":analysis.frame_stats(frames,observed_reads),
                      "audioOnsetsByMinute":minute_counts,"actions":run["actions"],
                      "passCounts":run["graph"]["passCounts"],
                      "pixelReadbacks":len(run["readbacks"]),
                      "markerDisagreements":[{"second":round(times[r["n"]]/1000,3),"predictedBright":r["expected"],"red":r["red"]} for r in run["readbacks"] if r["expected"] != (r["red"]>=128)],
                      "longestMasterOnsetGapSeconds":round(max(b-a for a,b in zip(run["audio"],run["audio"][1:])),4),
                      "errors":run["pageErrors"]+run["errors"]}}
if run["duration"] >= 600 and all(action["second"] >= 600 for action in run["actions"]):
    summary["steadyFirstTenMinutes"] = steady_window()

# Classify the end of each late frame by the browser-clock action markers.
# These are broad intervals observed by the driver, not CPU attribution.
if run["actions"] and all("audioStart" in a for a in run["actions"]):
    phases = {name: [] for name in ("track", "preset", "controls", "outside")}
    for frame in frames:
        _, seconds, interval = frame
        if interval < 25:
            continue
        t = seconds * 1000
        phase = "outside"
        for action in run["actions"]:
            if action["audioStart"] <= t <= action["end"]:
                phase = ("track" if t < action["presetStart"] else
                         "preset" if t < action["controlsStart"] else "controls")
                break
        phases[phase].append(interval)
    summary["fullSet"]["lateFramesByPhase"] = {
        phase: {"twoRefresh": sum(analysis.refresh_periods(d) == 2 for d in values),
                "threeOrMoreRefresh": sum(analysis.refresh_periods(d) >= 3 for d in values)}
        for phase, values in phases.items()
    }
Path(sys.argv[2]).write_text(json.dumps(summary,indent=2)+"\n")
