"""Compare an exported Steps ZIP to independent native 24-bit renders."""
import argparse
from io import BytesIO
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave
from zipfile import ZipFile

import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def samples(data, frames):
    with wave.open(BytesIO(data), "rb") as wav:
        if wav.getparams()[:4] != (1, 3, 48000, frames):
            raise ValueError("Expected matching mono 24-bit 48 kHz WAVs.")
        pcm = np.frombuffer(wav.readframes(frames), dtype=np.uint8).reshape(frames, 3)
    raw = pcm.astype(np.int32) @ np.array([1, 256, 65536], dtype=np.int32)
    return ((raw ^ 8388608) - 8388608).astype(np.float64)


def compare(bundle, folder):
    levels = json.loads(bundle.read(folder + "levels.json"))
    frames = levels["frames"]
    line = bundle.read(folder + "Pressure.line.json")
    with TemporaryDirectory() as tmp:
        path = Path(tmp, "line.json")
        path.write_bytes(line)
        for i, level in enumerate(levels["levels"]):
            name = level["name"]
            if not (("A-Direct" in name and i == 0) or ("B-Fitted" in name and i == 1)):
                raise ValueError("Use a Direct/Fitted export.")
            output = Path(tmp, f"{i}.wav")
            cmd = [ROOT / "target/release/acid-pal", "render", path, output]
            if folder + "Pressure.motion.json" in bundle.namelist():
                motion = Path(tmp, "Pressure.motion.json")
                motion.write_bytes(bundle.read(folder + motion.name))
                cmd.extend(["--motion", motion])
            if i:
                cmd.append("--fitted")
            subprocess.run(cmd, check=True, stdout=subprocess.PIPE)
            actual = samples(bundle.read(folder + name), frames)
            raw = samples(output.read_bytes(), frames)
            # Recover one gain for the entire file, including the fixed live
            # trim. Every transient, gate and filter output must still match.
            if np.max(np.abs(raw)) < 1 or np.max(np.abs(actual)) < 1:
                raise ValueError("Silent signal")
            scale = np.sum(actual * raw) / np.sum(raw * raw)
            error = np.max(np.abs(actual - scale * raw))
            peak = 20 * np.log10(np.max(np.abs(actual)) / 8388608)
            print(f"{name} frames={frames} gain={scale:.8f} max_error_lsb={error:.4f} peak_dbfs={peak:.3f}")
            # Both chains quantise once, the Wasm pair also applies an f32
            # trim. Include the native quantisation error at the measured gain.
            if scale <= 0 or error > 2 + scale or peak > -1.49:
                raise ValueError("Native signal disagreement or insufficient headroom")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    args = parser.parse_args()
    with ZipFile(args.zip) as bundle:
        folders = [path.removesuffix("Pressure.line.json") for path in bundle.namelist()
                   if path.endswith("Pressure.line.json")]
        if not folders:
            parser.error("Missing Pressure.line.json")
        for folder in folders:
            compare(bundle, folder)


if __name__ == "__main__":
    main()
