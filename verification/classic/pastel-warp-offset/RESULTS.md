# Pastel Primer feedback history

The first draw to diverge during ordinary playback was the frame-3 warp. Six of 256,000 texels differed by one RGB level. Three differences survived the overlays and entered frame 4. Preserving the float32 result of the scaled texture-coordinate offset cleared all six and restored byte-identical RGBA history through frame 3.

## Draw comparison

We captured the same synthetic sequence at 640 × 400 in native projectM 4.1.3 and Chrome WebGPU on Apple M4 Pro. Each engine consumed its own preceding output. The CSV compares the corresponding native attachment after each draw with the WebGPU target, with row orientation recorded explicitly. Each RGB count includes pixels with any differing RGB byte. Alpha counts are separate. [All 30 frames and draw comparisons](draws.csv)

| Frame | Warp differing pixels before → after | End-of-frame history before → after |
| --- | ---: | ---: |
| 2 | 0 → 0 | 0 → 0 |
| 3 | 6 → 0 | 3 → 0 |
| 4 | 17 → 9 | 15 → 8 |
| 30 | 232,055 → 228,008 | 231,911 → 227,872 |

At the six frame-3 locations, the incoming coordinates, noise color and audio addend agreed. After the second coordinate update, WebGPU's Y coordinate was one representable float32 step above projectM's. Preserving the product in the earlier vector accumulation `m_uv += (m_color * 0.01).xy` cleared the six warp pixels. Preserving only the later noise product cleared none. The translator now preserves the float32 product before adding a scaled vector to a two-component texture coordinate. [Measured shader terms](terms.json)

The regression fixture supplies the captured inputs one set per frame. Its composite compares the calculated Y coordinate directly with projectM's value. Native drew white for all six inputs. The browser failed all six on the previous renderer and passed all six with the fix. Run the fixture with `bun run build && bunx playwright test -c apps/playground/playwright.config.ts -g 'six measured float32 boundaries'`. [MilkDrop fixture](../../fixtures/scaled-uv-offset.milk)

## Five-checkpoint replay

Comparing generated shaders for all 541 renderable originals identified 14 affected files. All 14 were replayed at frames 1, 30, 60, 90 and 120. Ten matched all five and four still diverged. Every checkpoint retained its classification. Across the 70 images, mean absolute RGB error improved for nine, increased for ten and stayed equal for 51. [Affected originals](affected.json) · [Replay summary](checkpoint-summary.json) · [Corpus ledger](corpus.json)

| Pastel Primer checkpoint | Out-of-tolerance pixels before | After |
| --- | ---: | ---: |
| 1 | 0% | 0% |
| 30 | 50.14% | 43.69% |
| 60 | 60.01% | 58.53% |
| 90 | 62.06% | 57.22% |
| 120 | 42.31% | 39.70% |

The next observed difference is the frame-4 warp. Both incoming history and prior blur match byte for byte. Nine warp texels differ, with a maximum RGB difference of three levels. Eight differences survive in retained history. The shader operation responsible for those nine texels remains open.
