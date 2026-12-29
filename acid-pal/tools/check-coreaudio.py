#!/usr/bin/env python3
"""Play Pressure or an exported score on the default macOS output and check the measured periods."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


PRESSURE = "compositions/ap-001/pressure.json"


def duration(check_output, loops):
    """Read the native validator's played bar count, including performance order."""
    fields = dict(item.split("=", 1) for item in check_output.split() if "=" in item)
    bars, bpm = int(fields["bars"]), int(fields["bpm"])
    if not (1 <= loops and 1 <= bars and bars * loops <= 256 and 40 <= bpm <= 300):
        raise ValueError("Expected 1–256 total bars and 40–300 BPM.")
    return bars * loops, bpm


def short_duration(path, bars, bpm, loops):
    """A full take follows absolute musical time. An early stop is at a 48 kHz frame."""
    if not path:
        return None
    frames = json.loads(path.read_text(encoding="utf-8"))["take"]["frames"]
    full = (bars // loops * 240 * 48000 + bpm // 2) // bpm
    if type(frames) is not int or not 1 <= frames <= full:
        raise ValueError("Invalid motion length for this score.")
    if frames == full:
        return None
    if loops != 1:
        raise ValueError("Use one loop for a shortened take.")
    return frames


def expected_callbacks(bars, bpm, rate, frames, short=None, clock_only=False):
    # Same absolute round-half-up calculation as Plan::frame. Rounding
    # each loop separately can change the final callback count.
    samples = (bars * 240 * rate + bpm // 2) // bpm
    if short is not None:
        samples = min(samples, (short * rate + 24000) // 48000)
    if clock_only:
        # Start precedes the first downbeat by one pulse. Stop belongs
        # to the period containing the first frame after the full score.
        samples += (rate * 60 + 12 * bpm) // (24 * bpm) + 1
    return (samples + frames - 1) // frames


def failures(report, frames, bars=48, bpm=142, short=None, clock_only=False):
    fields = dict(item.split("=", 1) for item in report.split() if "=" in item)
    expected = dict(min_frames=str(frames), max_frames=str(frames), starved="false",
                    interrupted="false", over_budget="0", reported_xruns="0",
                    gaps_over_2x="0", rt_denied="false")
    if clock_only:
        packets = str(bars * 96 + 2)
        expected.update(host_dispatches=packets, packets=packets, expected_packets=packets)
    problems = [key for key, value in expected.items() if fields.get(key) != value]
    try:
        rate = int(fields.get("rate", 0))
        count = int(fields.get("callbacks", 0))
    except ValueError:
        rate = count = 0
    if not 44100 <= rate <= 96000 or count != expected_callbacks(bars, bpm, rate, frames, short, clock_only):
        problems.append("incomplete playback")
    return problems


def result(report, frames, attempt, status, bars=48, bpm=142, short=None, clock_only=False):
    """Capture only the numerical and boolean telemetry written by play."""
    metrics = {}
    for token in report.split():
        key, sep, raw = token.partition("=")
        if not sep:
            continue
        try:
            value = json.loads(raw)
        except ValueError:
            continue
        if isinstance(value, (int, float)):
            metrics[key] = value
    issues = failures(report, frames, bars, bpm, short, clock_only)
    if status:
        issues.append("playback error")
    return dict(requestedFrames=frames, attempt=attempt, exitCode=status,
                bars=bars, bpm=bpm, metrics=metrics, issues=issues)


def playback(size, fitted, score=PRESSURE, loops=1, motion=None, evolution=False, clock_port=None):
    command = ["target/release/acid-pal", "play", str(score), "--buffer-frames", str(size)]
    if loops != 1:
        command.extend(["--loops", str(loops)])
    if clock_port:
        command[1] = "perform"
        return [*command, "--clock-only", "--port", clock_port]
    if motion:
        command.extend(["--motion", str(motion)])
    if evolution:
        command.append("--evolution")
    elif fitted:
        command.append("--fitted")
    return command


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    voice_options = parser.add_mutually_exclusive_group()
    voice_options.add_argument("--evolution", action="store_true", help="Play the Evolution voice.")
    voice_options.add_argument("--fitted", action="store_true", help="Play the calibrated B voice.")
    parser.add_argument("--score", type=Path, default=ROOT / PRESSURE,
                        help="A native score, including a Pressure.line.json file from Steps.")
    parser.add_argument("--motion", type=Path, help="Matching Pressure.motion.json from Steps.")
    parser.add_argument("--loops", type=int, default=1, help="Continuous repeats per pass.")
    parser.add_argument("--clock-only-port", help="Play Evolution and send Start, Clock and Stop to this exact MIDI output. Can start connected equipment.")
    parser.add_argument("--passes", type=int, default=1)
    parser.add_argument("--report", type=Path,
                        help="Save the measurements for every pass in a new JSON file")
    args = parser.parse_args()
    if args.clock_only_port is not None:
        if not args.clock_only_port.strip() or args.fitted or args.motion:
            parser.error("Clock tests need an exact port and the Evolution score without a motion file.")
        args.evolution = True
    if args.passes < 1 or args.loops < 1:
        parser.error("Pass and loop counts must be positive.")
    if sys.platform != "darwin":
        parser.error("Core Audio requires a Mac with a connected output.")
    if args.report and args.report.exists():
        parser.error("Choose a new report path.")
    subprocess.run(["cargo", "build", "--locked", "--release", "--features", "live"],
                   cwd=ROOT, check=True)
    score = args.score.resolve()
    validated = subprocess.run(["target/release/acid-pal", "check", str(score)],
                               cwd=ROOT, text=True, stdout=subprocess.PIPE)
    if validated.returncode:
        parser.error("The native score check failed.")
    try:
        bars, bpm = duration(validated.stdout, args.loops)
        motion = args.motion.resolve() if args.motion else None
        short = short_duration(motion, bars, bpm, args.loops)
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.error(str(error))
    voice = "Evolution" if args.evolution else "Fitted" if args.fitted else "Direct"
    results = []
    for size in (512, 256):
        for i in range(args.passes):
            print(f"{bars} bars at {bpm} BPM, {voice} at {size} frames, pass {i+1} of {args.passes}", flush=True)
            played = subprocess.run(playback(size, args.fitted, score, args.loops, motion, args.evolution, args.clock_only_port),
                                    cwd=ROOT, text=True, stdout=subprocess.PIPE)
            print(played.stdout, end="", flush=True)
            row = result(played.stdout, size, i+1, played.returncode, bars, bpm, short, bool(args.clock_only_port))
            if args.clock_only_port:
                row["clockOnly"] = True
            row["voice"] = voice
            row["motion"] = motion is not None
            if short is not None:
                row["earlyStopFrame48k"] = short
            results.append(row)
            if row["issues"]:
                print("Failed checks", ", ".join(row["issues"]), file=sys.stderr)
            if row["metrics"].get("interrupted"):
                return finish(results, args.report, 130)
            if args.clock_only_port and row["issues"]:
                # Never re-start a receiver automatically after losing sync.
                return finish(results, args.report, 1)
    return finish(results, args.report, int(any(r["issues"] for r in results)))


def finish(results, path, status):
    if path:
        try:
            with path.open("x", encoding="utf-8") as out:
                json.dump(dict(format="acid-pal/coreaudio/1", results=results),
                          out, indent=2, allow_nan=False)
                out.write("\n")
        except (OSError, ValueError) as error:
            print("Cannot save report", error, file=sys.stderr)
            return status or 1
    return status


if __name__ == "__main__":
    sys.exit(main())
