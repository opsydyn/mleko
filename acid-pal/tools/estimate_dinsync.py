#!/usr/bin/env python3
"""Estimate filter travel from the dry saw recordings. Requires SciPy and NumPy.

Fit short-time harmonic magnitudes against the equation in ADR 0006. These
are effective crossings, not direct measurements of the transistor currents.
"""
import argparse
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

from dinsync import RATE, captures, reference, settings

F0 = 65.63
HARMONICS = np.arange(1, 131)
S = 2j * np.pi * F0 * HARMONICS
A = S * (S+109.9) * (S+34) / ((S+97.5) * (S+38.5) * (S+4.45))
B = S**2 * (S+46.5) * (S+4.4) / ((S+97.5) * (S+38.5) * (S+4.45) * (S+7.41))
C = S**2 / ((S+578.1) * (S+20))
TIMES = np.array([.025, .05, .08, .12, .18, .25, .36, .53, .8, 1.2])


def db(amplitude):
    return 20 * np.log10(np.maximum(1e-10, np.abs(amplitude)))


def profile(hz, feedback, tilt):
    x = S / (2 * np.pi * np.sqrt(2) * hz)
    p = (((8*x + 32)*x + 40)*x + 16)*x + 1
    base = 1.06 * A * C / (p + feedback * B * C) * S / (S + 2*np.pi*25)
    # A nuisance term for broad changes in spectral balance outside the peak.
    return db(base) + tilt * db((S + 2*np.pi*45) / (S + 2*np.pi*170))


def crossing(note, time, resonance):
    cycles = 3 if time < .2 else 4
    n = round(cycles * RATE / F0)
    start = round(time * RATE) - n // 2
    fft = np.fft.rfft(note[start:start+n] * np.hanning(n))
    measured = db(fft[HARMONICS * cycles] * 4 / n * HARMONICS)
    amplitude = measured - db(HARMONICS)
    weight = np.clip((amplitude + 85) / 20, 0., 1.) * np.maximum(1, HARMONICS / 10)**-.45

    def residual(p):
        hz, feedback, level, tilt = p
        error = profile(hz, feedback, tilt) + level - measured
        return np.r_[error * weight, .8*(feedback - 16*resonance), 2*(tilt - resonance)]

    # Multiple starting points reduce errors when the peak lies between harmonics.
    first = F0 * (np.argmax(measured - 100*(amplitude < -68)) + 1)
    starts = [first, first*1.3, first*1.8]
    if first < 300:
        starts += [100, 300, 650, 1500]
    level = measured[0] + db(1 + 15*resonance) + 5*resonance
    fits = (least_squares(residual, [h, 15.5*resonance, level, resonance],
                          bounds=([15, 0, -100, -1], [28000, 16.98, 10, 2]),
                          loss="soft_l1", max_nfev=25) for h in starts)
    return min(fits, key=lambda fit: fit.cost).x[0]


def fit_decay(hz):
    def residual(params):
        rest, excursion, tau = params
        return rest + excursion * np.exp(-TIMES / tau) - np.log2(hz)

    fit = least_squares(residual, [np.log2(hz[-1]), 1, .15],
                        bounds=([3, .1, .02], [12, 12, 1.6]), loss="soft_l1", f_scale=.045)
    rest, excursion, tau = fit.x
    return 2**rest, excursion, 1000*tau


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    print("file position rest_hz depth_octaves decay_ms")
    with reference(args.archive) as archive:
        for label in ("A1", "A3", "B3", "D3", "D4", "D5"):
            for i, y in enumerate(captures(archive, "SET-" + label)):
                if i % 4:
                    continue  # ordinary saw only
                position = 1 + i // 4
                q = settings(label[0], int(label[1]), position)[1]
                hz = [crossing(y, time, q) for time in TIMES]
                rest, depth, decay = fit_decay(hz)
                print(label, position, round(rest), round(depth, 2), round(decay))


if __name__ == "__main__":
    main()
