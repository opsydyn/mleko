# An integer viewport translation requires incompatible grid phases

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | For framebuffer Y = 128, slot 0, each origin admits a complete interval of phases that matches native coverage. The two intervals have a positive gap. |
| Evidence | Rescoring the stored projectM attachments reproduced all 1,188 observations, switch positions and capture hashes. A second verifier read the binary vertices and native tiles and reproduced both interval endpoints by integer enumeration. |
| Remaining uncertainty | These captures constrain exact viewport arithmetic followed by uniform grid snapping on the M4 Pro at 640 × 400. They do not identify the native transform or rounding stage. |
| Next | Use the two conflicting inputs to test an origin-sensitive calculation, freezing predictions at both origins before measuring fresh segments. A candidate must also preserve the six stable Y = 64 controls. |

## Exact witness

Phase is in units of one 1/256-pixel grid cell. For each axis, snap with floor(256 × window + phase), using the same phase for both endpoints. Choose horizontal when the absolute snapped X span equals or exceeds the Y span. The table gives the complete passing sets, including the lower endpoint and excluding the upper.

| Viewport Y origin | Passing phase interval | First vertical input offset | Inputs failing immediately below / at upper limit |
| ---: | --- | ---: | --- |
| 0 | [8193/16384, 8218/16384) | 0 | 0 / −1 |
| +1 | [8243/16384, 8268/16384) | −2 | −2 / −3 |

The gap is 25/16384 of one grid cell. At input offsets −2 and −1 the vertex bytes were identical across origins. After compensating the one-pixel translation in readback, both tiles matched horizontal coverage at origin 0 (peak alpha error 1; vertical error 137) and vertical coverage at origin +1 (peak error 1; horizontal error 138). The tolerance was 16. [Every conflicting input and its control errors](witnesses.csv)

An integer viewport translation adds exactly 256 to both endpoint Y coordinates in grid units. Under exact arithmetic and any fixed phase, flooring adds 256 to each snapped Y, so the endpoint span and predicted axis are invariant. The measured axis change rules out any such common phase for this segment. All six Y = 128 and all six Y = 256 segments had disjoint ranges. At Y = 64 all six segments had identical ranges at both origins. [Complete phase sets for all 18 segments](ranges.json)

## Reproduce

From a disposable Mleko checkout, set scratch to a fresh directory and archive to the original [blind capture study](../outline-blind-y/RESULTS.md) scratch directory containing vertices.bin, the native attachments for both origins and the hardware WebGPU controls.

```sh
study=verification/classic/outline-origin-conflict
prior=verification/classic/outline-blind-y
python3 "$prior/score.py" "$archive"
for file in scores.csv observations.csv hashes.txt; do cmp "$archive/$file" "$prior/$file"; done
python3 "$study/ranges.py" "$scratch"
python3 "$study/verify.py" "$archive" "$scratch"
for file in ranges.json witnesses.csv; do cmp "$scratch/$file" "$study/$file"; done
```

The primary solver partitions the entire unit phase interval at exact rational coordinate breakpoints. For the witness, the independent checker verifies that every breakpoint lies on the 1/16384 lattice, then tests all 16,384 half-open intervals at each origin against the measured axis on all 33 placements. This is an analysis of retained captures. Recommendation: hold renderer changes. Production remains at 431 matches, 54 visual divergences and 67 import failures.
