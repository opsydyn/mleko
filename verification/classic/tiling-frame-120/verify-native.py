"""Verify that readbacks preserve the plain reference and form a valid feedback sequence."""

import hashlib
import json
from pathlib import Path
import sys


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check(condition, message):
    if not condition:
        raise ValueError(message)


def read_stage(captures, frame, stage):
    path = captures / f"{frame}-{stage}.rgba"
    texture = path.read_bytes()
    pixels = 160 * 100 if stage in ("blur1", "prior1") else 640 * 400
    check(len(texture) == pixels * 4, f"Unexpected texture size: {path}")
    return texture


def verify(plain, captures):
    sequence = hashlib.sha256()
    for frame in range(1, 121):
        filename = f"{frame}.ppm"
        baseline = (plain / filename).read_bytes()
        instrumented = (captures / filename).read_bytes()
        check(instrumented == baseline, f"Changed final output: {filename}")
        sequence.update(instrumented)
    signal = (captures / "signals.f32").read_bytes()
    check((plain / "signals.f32").read_bytes() == signal, "Changed input signal")

    stages = ["feedback", "warp", "fill", "shapes", "basic", "overlay", "blur1", "prior1"]
    previous_overlay = None
    previous_blur = None
    for frame in range(1, 121):
        textures = {
            stage: read_stage(captures, frame, stage)
            for stage in stages if stage != "prior1" or frame > 1
        }
        if frame > 1:
            check(textures["feedback"] == previous_overlay, f"Feedback mismatch: {frame}")
            check(textures["prior1"] == previous_blur, f"Prior blur mismatch: {frame}")
        previous_overlay = textures["overlay"]
        previous_blur = textures["blur1"]

    return {
        "finalFramesIdentical": 120,
        "concatenatedPpmSha256": sequence.hexdigest(),
        "signalsSha256": digest(signal),
        "feedbackEqualToPreviousOverlay": {"from": 2, "through": 120},
        "priorBlurEqualToPreviousBlur": {"from": 2, "through": 120},
        "frame120": {
            "finalPpmSha256": digest((captures / "120.ppm").read_bytes()),
            "stageSha256": {stage: digest(read_stage(captures, 120, stage)) for stage in stages},
        },
    }


if __name__ == "__main__":
    plain, captures = map(Path, sys.argv[1:])
    print(json.dumps(verify(plain, captures), indent=2))
