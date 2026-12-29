"""Cut a matched reel from the four native renders made by mcp_variations.py."""
import argparse
import json
from pathlib import Path
import tempfile
import wave

from pressure_ab import RATE, check_wav, ffmpeg, match

TAKES = ("Main", "Glide", "Lift", "Punch")
BAR = RATE * 240 // 144


def render(project, output):
    output.mkdir(parents=True, exist_ok=False)
    reel = output / "Pressure-Endings.wav"
    frames = BAR * 8
    trim = (f"atrim=start_sample={28*BAR}:end_sample={36*BAR},asetpts=PTS-STARTPTS,"
            f"afade=t=in:ss=0:ns=96,afade=t=out:ss={frames-97}:ns=96")
    levels = {}
    with tempfile.TemporaryDirectory() as tmp, wave.open(str(reel), "wb") as writer:
        writer.setparams((1, 3, RATE, 0, "NONE", "not compressed"))
        for i, name in enumerate(TAKES):
            source = project / "agent-output" / f"audio-9-{3*i}.wav"
            check_wav(source, BAR * 36)
            cut = Path(tmp) / f"{name}.wav"
            ffmpeg(source, trim, "-c:a", "pcm_s24le", str(cut))
            clip = output / cut.name
            levels[name] = dict(start_frame=i*frames, **match(cut, clip, frames))
            with wave.open(str(clip), "rb") as reader:
                writer.writeframesraw(reader.readframes(frames))
    check_wav(reel, frames * len(TAKES))
    report = json.dumps(levels, indent=2) + "\n"
    (output / "levels.json").write_text(report)
    print(report, end="")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    render(args.project, args.output)
