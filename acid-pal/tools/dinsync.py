#!/usr/bin/env python3
"""Compare Direct, Fitted and Evolution with the Din Sync low-C tests. Requires NumPy.

Supply the original archive locally. Only summary statistics leave this process.
See docs/research/dinsync.md for the source, settings and interpretation.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import wave
import zipfile

import numpy as np

ARCHIVE = "f6aaeb3361f87ed1f215af1e17905562a11f978b8ed350a8e9e2be514917a450"
RATE = 44100
CENTRES = (25, 55, 90, 140, 220, 350, 600, 1050)
EDGES = (42, 96, 192, 384, 768, 1536, 3072, 6144, 12288)
# Transcribe the physical dial positions as the same Hz and ms in both voices.
CUTOFF = (160, 200, 350, 790, 1300)
DECAY = (72, 90, 240, 650, 1000)


def settings(group, knob, position):
    """A–E set all five controls. The named control takes values 1–4."""
    dials = ["ABCDE".index(group)] * 5
    dials[knob - 1] = position
    c, r, e, d, a = dials
    return CUTOFF[c], r / 4, e / 4, DECAY[d], a / 4


def score(panel, square, accent):
    c, r, e, d, a = panel
    patch = dict(wave="square" if square else "saw", resonance=r, env_mod=e,
                 decay_ms=d, accent=a, drive=0.39)
    steps = [dict(note=dict(pitch=36, accent=accent))] + ["tie"] * 15
    return dict(version=1, revision=0, locked=True, bpm=200, swing=50, patch=patch,
                patterns=[dict(cutoff_hz=c, steps=steps)])


def captures(archive, stem):
    with wave.open(io.BytesIO(archive.read(stem + ".wav"))) as wav:
        if wav.getparams()[:4] != (2, 2, RATE, 2166412):
            raise ValueError("Unexpected capture format for " + stem)
        x = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")
    y = x.reshape(-1, 2).mean(axis=1) / 32768
    for i in range(16):
        # One fixed origin retains the early accent and delayed ordinary attack.
        start = round(1.135 * RATE) + i * 3 * RATE
        body = y[start:start + round(1.3 * RATE)]
        before = y[start - RATE // 4:start - RATE // 20]
        if np.std(before) > 0.0005 or np.std(body[:RATE // 10]) < 0.0005:
            raise ValueError(f"Check note alignment in {stem}, note {i + 1}")
        yield body


def render(binary, panel, square, accent, voice):
    with tempfile.TemporaryDirectory() as tmp:
        path, wav = Path(tmp, "input.json"), Path(tmp, "note.wav")
        path.write_text(json.dumps(score(panel, square, accent)))
        args = [str(binary), "render", str(path), str(wav), "--rate", str(RATE)]
        if voice != "Direct":
            args.append("--" + voice.lower())
        subprocess.run(args, check=True, stdout=subprocess.DEVNULL)
        with wave.open(str(wav)) as file:
            if file.getparams()[:4] != (1, 3, RATE, round(1.2 * RATE)):
                raise ValueError("Unexpected render format")
            b = np.frombuffer(file.readframes(file.getnframes()), np.uint8)
        lo, mid, hi = b.reshape(-1, 3).astype(np.int32).T
        return ((hi ^ 128) * 65536 + mid * 256 + lo - 8388608) / 8388608


def features(y):
    n = round(0.046 * RATE)
    starts = np.rint(np.array(CENTRES) * RATE / 1000).astype(int) - n // 2
    z = np.stack([y[i:i+n] for i in starts])
    level = 10 * np.log10(np.mean(z ** 2, axis=1) + 1e-16)
    power = abs(np.fft.rfft(z * np.hanning(n), n=4096)) ** 2
    freqs = np.fft.rfftfreq(4096, 1 / RATE)
    edges = np.searchsorted(freqs, EDGES)
    energy = np.stack([power[:, a:b].sum(axis=1) for a, b in zip(edges, edges[1:])], axis=1)
    shape = 10 * np.log10(np.maximum(energy / energy.sum(axis=1, keepdims=True), 1e-4))
    # Only used on high-resonance saw notes. Counteract the saw's 1/f slope.
    band = slice(edges[0], edges[-1])
    crest = freqs[band][np.argmax(power[:, band] * freqs[band] ** 2, axis=1)]
    return np.column_stack((level, crest, shape))


def metrics(data, group_indices, groups="ABCDE"):
    """Axes are group, dial, position, wave, accent, time, feature."""
    ref, model = data[:, group_indices]
    delta = model - ref
    # Compare changing levels within a pair or sweep. The recording gain is unknown.
    accent = np.diff(delta[..., :4, 0], axis=4)
    res = delta[:, 1, :, :, 0, :, 0]
    res = res - res[:, :1]
    # Compare harmonic balance during the same resonance sweep too.
    bands = delta[:, 1, :, :, 0, :, 2:]
    res_shape = bands[:, 1:] - bands[:, :1]
    # High Q is uncommon in the middle group. Use only known high-Q settings.
    peaks = np.log2(model[..., 0, 0, :, 1] / ref[..., 0, 0, :, 1])
    attack = np.log2(model[..., 0, 1, :4, 1] / ref[..., 0, 1, :4, 1])
    high = np.array([[[settings(groups[g], k, p)[1] >= .75
                       for p in range(1, 5)] for k in range(1, 6)] for g in group_indices])

    def mae(x):
        return round(float(np.mean(abs(x))), 4)

    return dict(notes=80 * len(group_indices), band_db=mae(delta[..., 2:]),
                saw_db=mae(delta[:, :, :, 0, :, :, 2:]),
                square_db=mae(delta[:, :, :, 1, :, :, 2:]),
                accent_db=mae(accent), resonance_db=mae(res[:, 1:]),
                resonance_bands_db=mae(res_shape),
                accented_bands_db=mae(delta[..., 1, :4, 2:]),
                accent_peak_octaves=mae(attack[high]) if high.any() else None,
                peak_octaves=mae(peaks[high]) if high.any() else None,
                peak_notes=int(high.sum()))


def evaluate(archive, binary, voice, groups):
    results, synthetic = [], {}
    for group in groups:
        for k in range(1, 6):
            stem = f"SET-{group}{k}"
            for i, x in enumerate(captures(archive, stem)):
                key = (settings(group, k, i // 4 + 1), bool(i & 2), bool(i & 1))
                if key not in synthetic:
                    synthetic[key] = features(render(binary, *key, voice))
                results.append((features(x), synthetic[key]))
    return np.moveaxis(np.array(results).reshape(len(groups), 5, 4, 2, 2, 2,
                                                len(CENTRES), len(EDGES) + 1), 5, 0)


def reference(path):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != ARCHIVE:
            raise ValueError("Expected the original Din Sync x0x-reference.zip archive")
    return zipfile.ZipFile(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--binary", type=Path, default=Path("target/release/acid-pal"))
    voices = parser.add_mutually_exclusive_group()
    voices.add_argument("--evolution", action="store_true", help="Only measure Evolution.")
    voices.add_argument("--fitted-only", action="store_true", help="Only measure the fitted engine.")
    parser.add_argument("--development", action="store_true", help="Exclude all SET-C files")
    args = parser.parse_args()
    groups = "ABDE" if args.development else "ABCDE"
    with reference(args.archive) as archive:
        selected = ["Evolution"] if args.evolution else ["Fitted"] if args.fitted_only else ["Direct", "Fitted"]
        for voice in selected:
            data = evaluate(archive, args.binary.resolve(), voice, groups)
            train = [groups.index(g) for g in "ABDE"]
            result = dict(voice=voice, development=metrics(data, train, groups))
            if not args.development:
                result.update(held_out=metrics(data, [2]), overall=metrics(data, list(range(5))))
            print(json.dumps(result), flush=True)


if __name__ == "__main__":
    main()
