"""Build an offline comparison from a Widmo native-reference PPM and a browser PNG."""
import argparse
import base64
import html
from pathlib import Path
import struct
import zlib

def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

def native_png(path):
    magic, size, maximum, rgb = path.read_bytes().split(b"\n", 3)
    width, height = map(int, size.split())
    if magic != b"P6" or maximum != b"255" or len(rgb) != height * width * 3:
        raise ValueError("Expected an 8-bit RGB reference from the native harness")
    stride = width * 3
    rows = b"".join(b"\0" + rgb[i:i + stride] for i in range(0, len(rgb), stride))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))

parser = argparse.ArgumentParser(description=__doc__)
for arg in ["reference", "candidate", "output"]:
    parser.add_argument(arg, type=Path)
parser.add_argument("--title", default="Frame comparison")
args = parser.parse_args()
template = Path(__file__).with_name("inspector.html").read_text()
for key, data in [("REFERENCE", native_png(args.reference)), ("CANDIDATE", args.candidate.read_bytes())]:
    template = template.replace("{{" + key + "}}", base64.b64encode(data).decode("ascii"))
args.output.write_text(template.replace("{{TITLE}}", html.escape(args.title)))
