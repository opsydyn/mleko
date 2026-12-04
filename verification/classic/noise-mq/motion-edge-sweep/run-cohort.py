"""Replay the motion-stage originals listed in this study's manifest, against its baseline."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pack")
    parser.add_argument("reference")
    parser.add_argument("output")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[4]
    names = json.loads(Path(__file__).with_name("affected.json").read_text())
    selector = "^(?:" + "|".join(map(re.escape, names)) + ")$"
    sys.exit(subprocess.call([sys.executable, root / "verification/native/batch.py", args.pack,
                              args.reference, args.output, "--baseline",
                              root / "verification/classic/noise-mq/corpus.json", "--select", selector],
                             cwd=root))
