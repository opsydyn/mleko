# Waveform raster rows

On 2 December 2026, the original *Unchained - Spinal Mixdown 2* first exceeded a comparison limit at frame 80. At frame 79 the two waveform lines had already shifted by one pixel. Recursive feedback carried that disagreement forward until 15.22% of the frame differed at frame 120. This comparison used the fixed 48 kHz stereo input, 640 × 400 pixels, 60 logical frames per second, hardware WebGPU in Chrome and native projectM 4.1.3 on an Apple M4 Pro.

## Isolating the first difference

At frame 78 no pixel differed by more than 16 channel levels. At frame 79 every pixel over that threshold lay in rows 148–150 or 249–251. The bright lines fell on rows 149 and 249 in Mleko and on 150 and 250 in native projectM. Across the 825 warp vertices at frame 79, the maximum absolute difference among the eight Q registers was below 0.000002. The rotation, zoom, stretch, center and translation values also agreed within 0.000002.

An independent control keeps the waveform flat from the first frame by setting its scale to zero. A native capture of that preset gave bright rows 150 and 250 at x coordinates 160, 320 and 480. Hardware Chrome with Mleko at `5e22914` failed on the first column, reporting rows 149 and 249. The regression test loads the same file through the playground and reads the canvas. [Control preset](../../fixtures/flat-double-line.milk)

First Light already resolves waveform vertices near a horizontal pixel boundary toward the following raster row. The classic double-line mode now uses the same WGSL function after smoothing and instance offsets when it draws connected lines. During verification, applying this rule to custom waveform lines pushed *Rozzor & StudioMusic - Vertigyny (Geiss Shape Mod)* over its changed-pixel limit at frame 30. That experiment located the boundary for this correction. The failure occurred as the synthetic input fell silent and the lines became horizontal.

## Full-sequence measurements

All four originals met every existing tolerance at every frame. The freshly captured native references for the three previously diverging presets reproduced the earlier five native checkpoints byte-for-byte. The table reports the worst values across 120 frames for each preset. A changed pixel has an absolute difference greater than 16 in any channel. [All 480 frame measurements and input hashes](sequences.json)

| Preset | Maximum mean RGB error out of 255 | Maximum changed pixels |
| --- | ---: | ---: |
| Spinal Mixdown 2 | 0.3062 | 0.0160% |
| Unclaimed Wreckage 2 (Hemi-Sync) | 0.0562 | 0.0465% |
| Unclaimed Wreckage 2 (Sub-Spinal Daemon) | 0.0284 | 0.0316% |
| Dragon Science | 0.0032 | 0% |

At frame 120, Spinal Mixdown’s mean RGB error fell from 7.3199 to 0.0034. [Earlier Mleko frame](spinal-before-120.png) · [Corrected Mleko frame](spinal-frame-120.png) · [Native frame](spinal-native-120.png)

## Collection result

The importer accepted 164 of the 552 pinned originals. All 164 were rerun at five checkpoints. **95 passed, 69 differed, and 388 stopped in the importer**. All 88 previous matches passed again. Alongside the three Unchained presets, *Aderrasi - Party Mutant*, *Aderrasi - Visitor*, *Rovastar - Alpha Conflict* and *Rozzor & Aderrasi - Canon* became matches. *Vertigyny* passed with 0.797% changed pixels at frame 30. The existing Bmelgren regression still has 75% foreground precision at frame 90. [Per-file outcomes and checkpoint measurements](corpus.json)

The delivered production build passed all 12 full-sequence comparisons (1,440 frames), plus the 120-frame First Light comparisons for both PCM and recorded signals. The workspace gate passed all 13 tasks, including 254 unit tests and 15 browser tests. The separate full-corpus command exited nonzero for the 69 visual differences. These measurements cover one GPU and one synthetic stereo fixture.

## Reproduce

The [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos) pin the original files and native reference. Use the four names and hashes in the sequence measurements. Set `MLEKO_ALL_FRAMES=1` for native capture and Playwright and `MLEKO_RGB_MASK=1` for Playwright. The workspace browser suite includes the flat-waveform regression.
