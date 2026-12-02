"""Generate paired local controls from the digest-pinned original."""
import hashlib
import re
import sys
from pathlib import Path

original, directory = map(Path, sys.argv[1:])
raw = original.read_bytes()
assert hashlib.sha256(raw).hexdigest() == "81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255"
directory.mkdir(exist_ok=True)
(directory / "original.milk").write_bytes(raw)
fixed = raw
for channel, variable, value in [(b"r", b"redif", b"1"), (b"g", b"greenif", b"0.5"), (b"b", b"blueif", b"0.25")]:
    key = b"ob_" + channel + b"="
    assert fixed.count(key + variable + b";") == 1
    fixed = fixed.replace(key + variable + b";", key + value + b";")
(directory / "constant.milk").write_bytes(fixed)
assert len(re.findall(rb"GetBlur[123]\(uv\)", fixed)) == 4
(directory / "constant-no-blur.milk").write_bytes(re.sub(rb"GetBlur[123]\(uv\)", b"tex2D(sampler_main,uv).rgb", fixed))
