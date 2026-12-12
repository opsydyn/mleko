"""Find gaps in actual queue submissions and identify intermediate Player callbacks."""
from collections import Counter
import json
from pathlib import Path

root = Path(__file__).resolve().parent
for i in (8, 17):
    for build in ("before", "after"):
        row = json.loads((root/f"{build}-{i}.json").read_text())
        a, b = row["callbacks"], row["submits"]
        assert row["width"] == 3840 and row["height"] == 2160 and not row["fallback"]
        assert row["tick"] == row["blocks"] == len(b)
        assert b[-1] - b[0] >= 59000
        assert not (Counter(b) - Counter(a))
        gaps = [(x, y) for x,y in zip(b, b[1:]) if y-x >= 25]
        print(row["name"],build,len(a),"callbacks",len(b),"submissions",
              "max",max(row["ms"]),"ms",len(gaps),"gaps")
        for x,y in gaps:
            print("at",round(x-b[0],2),"ms",round(y-x,2),"ms gap, callbacks inside",
                  [round(t-x,2) for t in a if x<t<y])
        print("skipped callback offsets (ms)",[round(t-a[0],2) for t in (Counter(a)-Counter(b)).elements()])
