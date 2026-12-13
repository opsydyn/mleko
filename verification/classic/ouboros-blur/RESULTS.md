# Ouboros and a blur named in a comment

Frame 1 of *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 byte for byte on the Apple M4 Pro, and frames 1–27 all pass. Its warp shader opens with `#define MyGet GetPixel //GetBlur1`. projectM finds `GetBlur1` by searching the raw shader text, comments included, so it allocates blur textures it never samples. On the frame it allocates them, the overlays are drawn into the window instead of the history, so projectM’s first main image is black. Mleko counted only the blur levels a shader samples, so it drew the overlays. Replaying the four affected originals gained one checkpoint and lost none. *Ouboros* still diverges from frame 28 onward, so the ledger still records **514 matches, 27 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frames diverged

At frame 1 projectM displayed black, while Mleko displayed 3,448 pixels of a dotted wave spiral and a dotted circle. The composite brightens only pixels with a small local gradient, so it hid the cause. Replacing the composite with `ret = tex2D(sampler_main, uv).xyz;` showed that the main images already differed. projectM’s frame-1 main image had no lit pixels. Its later active-pixel counts trailed Mleko’s by one frame.

| Frame | Mleko active pixels | projectM active pixels |
| ---: | ---: | ---: |
| 1 | 2,579 | 0 |
| 2 | 8,034 | 2,586 |
| 3 | 16,891 | 7,996 |
| 4 | 25,078 | 16,720 |

Deleting only the comment `//GetBlur1` from the same pass-through copy made projectM draw the frame-1 overlays. Its main image then had 252,095 lit pixels, the same count as Mleko’s, and the two differed at 22 pixels. [Main-image controls and sequence](trace.json)

## projectM’s rule

`MilkdropShader::GetReferencedSamplers` searches the unprocessed shader text for `GetBlur3`, `GetBlur2` and `GetBlur1`, case-sensitively. It also collects every name after `sampler_` or `texsize_` up to a delimiter, and a lowercased `blur1`, `blur2` or `blur3` raises the level. The [startup draw-target trace](../pastel-draw-target/RESULTS.md) showed that the first blur allocation leaves the default framebuffer bound for that frame’s overlays.

## Production change

The importer now finds projectM’s allocated blur level with the same text search. It uses that level for the startup overlay mask and for the blur-sampler state of textured shapes. It still renders and binds only the blur levels a shader samples, so a comment adds no blur passes. A unit test covers `GetBlurN` in line and block comments, sampler and texsize names, the composite stage, a lowercase spelling and a name without a delimiter. [Allocated blur level](../../../packages/mleko/src/milk-shader.ts)

## Regression fixture

The [fixture](../../fixtures/comment-blur.milk) clears the warp each frame, names `GetBlur1` in a comment and draws one green square. projectM shows black at frame 1 and 3,249 green pixels at the later checkpoints. Without the correction, Mleko drew the square at frame 1 and failed with precision 0. With it, all five checkpoints match projectM in every RGB byte. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Applying both rules to every renderable original found four whose allocated blur exists only in text that nothing samples. Fresh projectM references were captured for all four, and each was replayed at frames 1, 30, 60, 90 and 120. [Replayed originals](affected.json)

| Original | Before | After |
| --- | --- | --- |
| Ouboros (Metal Finish 2) | passes frame 90 | passes frames 1 and 90 |
| Goody - The Shakes | all five | all five, identical measurements |
| Stahlregen + Flexi - dots (layered) | all five | all five, identical measurements |
| witchcraft (Stahl’s Mirror Crossfire Mix) | all five | all five, identical measurements |

## Next difference

Over 120 consecutive frames, *Ouboros* now passes 46 instead of 19. The first failure is at frame 28. Mean RGB error grows from 0.017 at frame 5 to 0.35 at frame 10 and 2.45 at frame 30. The warp spreads bright pixels along luminance gradients, which may amplify small upstream differences. Frames 90 and 120 measure as before, so this later difference, not the startup frame, now limits the preset.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison comment-blur'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/comment-blur.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/int-floor/corpus.json --select '^Milkdrop-Original/Goody - The Shakes\.milk$'
python3 verification/native/closeout.py verification/classic/int-floor/corpus.json "$BATCH"
```
