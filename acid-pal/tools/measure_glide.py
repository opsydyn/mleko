"""Estimate a slide time constant from rendered saw cycles, independently of the DSP."""
import json
import math
from pathlib import Path
import statistics
import subprocess
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]


def phrase(low, high):
    # Keep the filter open and resonance down so the steep edge of each
    # saw cycle is visible. Two glides per bar, first up and then down.
    def pair(a, b):
        return [{"note": {"pitch": a, "slide": True}},
                {"note": {"pitch": b}}, "tie", "tie", "rest", "rest", "rest", "rest"]

    return dict(version=1, revision=0, locked=True, bpm=120, swing=50,
                patch=dict(wave="saw", resonance=0, env_mod=0, decay_ms=210,
                           accent=0, drive=0.39),
                patterns=[dict(cutoff_hz=6000, steps=pair(low, high) + pair(high, low))])


def cycles(samples, rate):
    # Subsample timing by parabolic interpolation at each strong negative
    # derivative. Reject secondary ripples in the vicinity of the edge.
    diff = [a-b for a, b in zip(samples, samples[1:])]
    threshold = max(diff) * 0.45
    edges = []
    for i in range(1, len(diff)-1):
        l, c, r = diff[i-1], diff[i], diff[i+1]
        if c > threshold and l <= c > r and (not edges or i - edges[-1] > rate / 600):
            edges.append(i + 0.5 + (l - r) / (2 * (l - 2*c + r)))
    return edges


def estimate(samples, rate, start, pitch, direction):
    edges = cycles(samples[start:start + rate // 10], rate)
    times, logs = [], []
    target = 440 * 2 ** ((pitch - 69) / 12)
    for a, b in zip(edges, edges[1:]):
        ms = 500 * (a+b) / rate
        if 5 <= ms <= 65:
            cents = direction * 1200 * math.log2(target * (b-a) / rate)
            if not 0 < cents < 1200:
                raise ValueError("Saw edge did not approach the requested pitch.")
            times.append(ms)
            logs.append(math.log(cents / 1200))
    if len(times) < 6:
        raise ValueError("Too few cycles to estimate pitch.")
    fit = statistics.linear_regression(times, logs)
    if fit.slope >= 0:
        raise ValueError("Pitch error did not decay.")
    return -1 / fit.slope, 1200 * math.exp(fit.intercept + 60 * fit.slope)


def render(rate, fitted, low, high):
    with tempfile.TemporaryDirectory() as folder:
        line, wav = Path(folder, "slide.json"), Path(folder, "slide.wav")
        line.write_text(json.dumps(phrase(low, high)))
        cmd = [ROOT / "target/release/acid-pal", "render", line, wav, "--rate", str(rate)]
        if fitted:
            cmd.append("--fitted")
        subprocess.run(cmd, cwd=ROOT, stdout=subprocess.PIPE, check=True)
        with wave.open(str(wav), "rb") as w:
            if w.getparams()[:4] != (1, 3, rate, 2*rate):
                raise ValueError("Expected one bar of mono 24-bit audio.")
            data = w.readframes(w.getnframes())
        samples = [int.from_bytes(data[i:i+3], "little", signed=True) for i in range(0, len(data), 3)]
    for step, target, direction in [(1, high, 1), (9, low, -1)]:
        start = (rate * step + 4) // 8
        tau, residual = estimate(samples, rate, start, target, direction)
        yield dict(rate=rate, voice="Fitted" if fitted else "Direct",
                   low=low, direction="up" if direction > 0 else "down",
                   tauMs=round(tau, 4), centsLeftAt60ms=round(residual, 2))


def main():
    rows = [row for rate in (44100, 48000, 96000) for fitted in (False, True)
            for low in (45, 57) for row in render(rate, fitted, low, low+12)]
    print(json.dumps(rows, indent=2))
    # Regression tolerance for this estimator, including filtering and
    # different cycle lengths. This is not an interval for hardware units.
    if any(abs(r["tauMs"] - 22) > 0.5 for r in rows):
        raise SystemExit("A rendered glide deviated by more than 0.5 ms from 22 ms.")


if __name__ == "__main__":
    main()
