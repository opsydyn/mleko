"""Record the evaluated outer border channels passed to the storage buffer."""
from pathlib import Path
p = Path("packages/widmo/src/legacy.ts")
s = p.read_text()
marker = "      q.forEach((key, i) => {\n        out[i]"
assert s.count(marker) == 1
p.write_text(s.replace(marker, """      if (hasBorders && tick < 2) Object.assign(window, {
        observedBorder: Array.from(out.subarray(borderStart + 2, borderStart + 6)),
      });
""" + marker))
