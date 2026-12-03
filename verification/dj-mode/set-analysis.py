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
if run["pageErrors"] or run["errors"] or run["skippedReadbacks"]:
    raise ValueError("Incomplete browser capture")
if (run["graph"]["width"], run["graph"]["height"]) != (1920, 1080):
    raise ValueError("Unexpected size")
if run["state"] != "visible" or run["sink"] != "none":
    raise ValueError("Unexpected browser route")
intervals = run["intervalTenthsMs"]
times = [run["firstFrameMs"]] + [run["firstFrameMs"] + delta / 10 for delta in accumulate(intervals)]
cut = next((i for i, t in enumerate(times) if t >= 600_000), len(times))
first = {**run, "intervalTenthsMs": intervals[:cut-1], "duration": 600,
         "audio": [t for t in run["audio"] if t < run["audioStart"] + 600],
         "readbacks": [r for r in run["readbacks"] if r["n"] < cut]}
# The full-set graph includes the work of warming replacement presets.
first["graph"] = {**first["graph"], "tick":cut}
frames = [(i+1,t/1000,delta/10) for i,(t,delta) in enumerate(zip(times[1:],intervals))]
observed_reads = {r["n"] for r in run["readbacks"]}
minute_counts=[]
for minute in range(round(run["duration"]/60)):
    start = run["audioStart"] + minute*60
    minute_counts.append(sum(start <= p < start+60 for p in run["audio"]))
summary = {"steadyFirstTenMinutes":analysis.report_route(first,"dj"),
           "fullSet":{"seconds":run["duration"],"frames":len(times),
                      "cadence":analysis.frame_stats(frames,observed_reads),
                      "audioOnsetsByMinute":minute_counts,"actions":run["actions"],
                      "passCounts":run["graph"]["passCounts"],
                      "pixelReadbacks":len(run["readbacks"]),
                      "markerDisagreements":[{"second":round(times[r["n"]]/1000,3),"predictedBright":r["expected"],"red":r["red"]} for r in run["readbacks"] if r["expected"] != (r["red"]>=128)],
                      "longestMasterOnsetGapSeconds":round(max(b-a for a,b in zip(run["audio"],run["audio"][1:])),4),
                      "errors":run["pageErrors"]+run["errors"]}}
Path(sys.argv[2]).write_text(json.dumps(summary,indent=2)+"\n")
