# Ouboros and products in sums

*Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 on the Apple M4 Pro at all five checkpoints and passes all 120 consecutive frames. Its first 47 frames match byte for byte. Frame 8 of its warp shader added a varying product to a coordinate. projectM rounds the product and then adds it. Chrome's Metal compiler fused the two into one multiply-add, so the coordinate's last bit differed and some texture samples moved. Control shaders showed that projectM does this for any product added to a term that varies, and fuses only with a constant term. Mleko now rounds such products. Replaying the 229 importable originals whose shaders change gained 11 checkpoints and lost none. Four originals now match at all five checkpoints, byte-identical checkpoints rose from 462 to 487, and mean RGB error over the corpus fell from 0.2841 to 0.2287. The ledger now records **522 matches, 19 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

After the [dot-tie correction](../ouboros-dot-ties/RESULTS.md), frame 8 of *Ouboros* differed from projectM at 7 pixels. A copy that hid every shape and wave at frames 7 and 8 still differed at one pixel, (343, 185), by one level in green, so the difference was in the warp shader:

```hlsl
float2 grad = float2(lums.x-lums.y, lums.z-lums.w)*str*1000/grad_rad;
grad = (saturate(grad*0.5+0.5)*2-1)*1.4;
ret = tex2D( sampler_fc_main, uv + grad*texsize.zw ).xyz;
…
float2 uv_echo = (uv - 0.5)*float2(-1,-1) + 0.5;
…
float3 ret2 = tex2D(sampler_fc_main, uv_echo + grad2*texsize.zw).xyz;
ret = lerp(ret,ret2,0.50);
```

Copies whose warp wrote the low bits of one intermediate at frame 8 located the difference. The brightness differences matched projectM at every pixel. The mirrored sample `ret2` differed at 5 pixels by a sixteenth of a level, and its coordinate differed at 1,133 pixels in x and 2,801 in y. [Frame-8 trace](trace.json)

| Intermediate at frame 8 | Differing pixels |
| --- | ---: |
| `lums.x - lums.y` | 0 |
| `saturate(grad*0.5+0.5)`, x | 1,846 |
| First sample, each channel | 1 |
| `ret2`, each channel | 5 |
| `uv_echo + grad2*texsize.zw`, x and y | 1,133 and 2,801 |

The clamped gradient differed too: projectM rounds `grad` before computing `grad*0.5+0.5`, and Metal folded the chain into one multiply-add. Rounding `grad` in Mleko made the clamp match at every pixel but changed no rendered pixel over 120 frames, because texture filtering resolves too few sub-texel bits for those differences to reach the image. The rule below does not include it.

## projectM's rule

Computed from projectM's own bits of `uv_echo` and `grad2`, rounding the product `grad2*texsize.zw` and then adding it reproduced projectM's coordinate at all 251,064 pixels in both lanes. The fused form reproduced 249,931 in x and 248,263 in y. A Mleko variant that rounded only that product matched projectM at frame 8, and over 120 frames *Ouboros* then differed at 267,405 pixels instead of 6,328,976.

Control shaders then wrote the low bits of twelve sums, one per channel. With the translation before the change, eleven differed from projectM, between 89 and 51,784 pixels per frame. Rounding every product before a sum broke the mirrored local `(uv - 0.5)*float2(-1,-1) + 0.5`, which projectM folds with its constant, and the sums that read it differed at about 5,000 pixels. Rounding only products of two varying factors missed `uv*0.9 + g*texsize.zw`. Rounding a product only when the other term varies matched every control at every checkpoint.

| Sum | Before | Rule |
| --- | ---: | ---: |
| `uv + g*texsize.zw` | 165 | 0 |
| `e + g*texsize.zw`, with `e` the mirrored local | 177 | 0 |
| `g*texsize.zw - uv` | 162 | 0 |
| `uv*0.9 + g*texsize.zw` | 51,784 | 0 |
| `uv.x*g.x + uv.y` | 35,891 | 0 |
| `n1*0.6 + n2*0.4`, two noise samples | 42,172 | 0 |
| `v += g*texsize.zw` | 165 | 0 |
| `uv*g + 0.25` | 0 | 0 |

*Pixels differing from projectM at frame 1. `g` is a noise-texture sample. Frames 30, 60, 90 and 120 behave alike. The constant sum matched with the product fused, so projectM fuses there as Metal does.*

## Production change

The translator now rounds a non-integer product before adding it to, or subtracting it from, another term when both terms vary. A value varies when it reads a texture or names a shader variable or uniform. A compound `+=` or `-=` whose right-hand side is a varying product rounds the product too. Products with a constant term, products of constants and integer arithmetic keep their emitted form. Two narrower rules already rounded such products: the scaled vectors forming the main texture address and the offset added to the UV accumulator. The new rule skips operands they already observe. [Shader widths](../../../packages/mleko/src/shader-width.ts) · [Shader translator](../../../packages/mleko/src/milk-shader.ts)

The product is observed through `modf`, as the tangent rule's products are: the whole and fractional parts reconstruct it exactly, so Metal cannot fuse it into the sum. The select barrier that the other rules use did not hold for `grad`: Metal folded the arithmetic through it, and the clamp still differed at the same 1,846 pixels.

A unit test checks the emitted code for a product on either side of a sum and of a difference, two products, a three-factor product, a scalar, colour products and both compound sums. It also checks eight forms that must stay unrounded, including a constant term, a product of constants, a compound product and a compound sum without a product. Each of eight targeted mutations of the rule fails it, such as dropping either side, the check that the other term varies, subtraction or the compound case.

## Regression fixture

The [fixture](../../fixtures/product-sums.milk) writes the low bits of a compound sum, a scalar product sum and two scaled noise samples added together. Before the change, between 72,221 and 73,031 pixels differed from projectM at frames 1, 30, 60, 90 and 120. Mean RGB error was at most 0.40 and at most 0.25% of pixels changed, within the usual tolerances, so the comparison requires every RGB byte to equal projectM's. With the change, all five checkpoints match exactly. [Fixture measurements](fixture-metrics.json)

![Fixture pixels differing from projectM at frame 30: before and after the change](fixture-differences.png)

*Frame 30 of the fixture. Orange marks a pixel whose RGB bytes differ from projectM's. Left: before the change. Right: after it.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change affects the translated shaders of 238 originals. The 229 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The other nine still fail to import. Measurements changed for 188 originals. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Originals matching at all five checkpoints | 518 | 522 |
| Passing checkpoints gained or lost | — | +11, −0 |
| Byte-identical checkpoints of the 229 replayed originals | 288 | 313 |
| Byte-identical checkpoints of all 541 importable originals | 462 | 487 |
| Mean RGB error over all 2,705 checkpoints | 0.2841 | 0.2287 |

*Geiss - Cosmic Dust 2 - Tiny Reaction Diffusion Mix*, *Geiss - Explosion 2*, *Stahlregen & Flexi + Geiss - Tiger No.5 (Random texture flow)* and *Ouboros* now match at all five checkpoints. *Ouboros*'s frame-60 error fell from 2.68 to 0.002, and it became byte-identical at frames 30 and 90. *fed - slowfast 1.1*, *martin - lightning [Goody tunnel artifact tweak]*, *martin - mucus cervix*, *martin - volcano* and *shifter - liquid circuitry* each gained one checkpoint and still diverge. The error of *martin - Geiss - Psychotic Roulette* at frame 120 fell from 176.5 to 94.7. The five largest falls account for three quarters of the fall in mean error.

Twenty-nine checkpoints became byte-identical, including all four of *Geiss - Blur Mix 3* and *martin - first try* and three of *fiShbRaiN + geiss - witchcraft (Stahl's Mirror Crossfire Mix)*. Four lost byte identity, all at frame 1: *fiShbRaiN + Flexi - witchcraft 2.0*, *martin - disco mix 2*, *martin - organic light* and *Hexcollie + Flexi - Faceless Frog [rmx]*. Each still matches at all five checkpoints, with frame-1 error at most 0.0012.

Of the 1,145 replayed checkpoints, mean RGB error fell at 523 and was unchanged at 463. It rose at 159. One hundred and thirty-nine of those rises are in 77 originals that still match at all five checkpoints, none by more than 0.05. The other 20 are in diverging originals. The largest is 0.57 at frame 60 of *Psychotic Roulette*, where the error was already 5.94.

## Next difference

Over 120 consecutive frames, *Ouboros* now passes all 120 and matches byte for byte at frames 1 to 47 and 74 to 110. It first differs at frame 48, at 22 pixels around a classic waveform dot that projectM draws two rows lower. The dot copy in the [dot-tie results](../ouboros-dot-ties/RESULTS.md#remaining-differences) differs at the same frame: Mleko's classic waveform vertex differs from projectM's by a few float32 ulps there, so the dot snaps to the other row. The [classic-circle correction](../ouboros-classic-circle/RESULTS.md) traces it. [Ouboros over 120 frames](trace.json)

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison product-sums'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/product-sums.milk
```

To replay the originals, pass each name in [affected.json](affected.json) that does not record an import error to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1])) if r["was"] != "import-error"))' \
  verification/classic/ouboros-product-sums/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-dot-ties/corpus.json
python3 verification/native/closeout.py verification/classic/ouboros-dot-ties/corpus.json "$BATCH"
```
