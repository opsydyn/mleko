"""Check saved single-pass check-jack.sh --perform logs without opening a device."""
import argparse
import json
from pathlib import Path
import re
import sys


def metrics(line):
    return {k: json.loads(v) for k, v in re.findall(r"\b(\w+)=(-?\d+(?:\.\d+)?)(?=\s|$)", line)}


def result(log, period):
    """Keep graph continuity independent from callback deadlines and server health."""
    rows = log.splitlines()
    full = [i for i, row in enumerate(rows) if "test full_pressure_and_s1_automation ... " in row]
    sender = metrics(rows[full[0]]) if len(full) == 1 else {}
    receiver = metrics(rows[full[0] + 1]) if len(full) == 1 and full[0] + 1 < len(rows) else {}
    expected = dict(rate=48000, min_frames=period, max_frames=period, frames=2880000,
                    audio_start=833, midi_start=833, callbacks=(2880000 + 833 + period - 1) // period,
                    packets=4962, expected_packets=4962)
    graph = [k for k, v in expected.items() if sender.get(k) != v]
    for k, v in dict(compared_frames=2880000, differing_frames=0, midi_packets=4962, lead_frames=0).items():
        if receiver.get(k) != v:
            graph.append(k)
    if log.count("test result: ok. 3 passed; 0 failed") != 1 or "test result: FAILED" in log:
        graph.append("incomplete or failed graph tests")

    timing = []
    if "JACK server starting" not in log or "Jack main caught signal 2" not in log:
        timing.append("incomplete server log")
    xruns = log.count("JackTimedDriver::Process XRun")
    if xruns or "Process error" in log or "JACK reported missed cycles" in log:
        timing.append("server missed cycles")
    # Include the compensated clock and deliberate unplug subtests in the deadline check.
    senders = [metrics(line) for line in rows if "expected_packets=" in line]
    if len(senders) != 3:
        timing.append("incomplete sender reports")
    for key in ("reported_xruns", "over_budget", "gaps_over_2x"):
        if any(s.get(key) != 0 for s in senders):
            timing.append(key)
    return dict(period_frames=period, passed=not graph and not timing, graph_issues=graph,
                timing_issues=timing, server_timer_xruns=xruns, full_pressure={**sender, **receiver})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("logs", type=Path, help="Directory with perform-512.log and perform-256.log")
    logs = parser.parse_args().logs
    results = [result((logs / f"perform-{p}.log").read_text(), p) for p in (512, 256)]
    print(json.dumps({"backend": "JACK dummy", "physical_devices": False, "runs": results}, indent=2))
    sys.exit(0 if all(row["passed"] for row in results) else 1)
