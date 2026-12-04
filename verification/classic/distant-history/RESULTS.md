# Frame 120 of the distant point between

The hardware replay covered all 115 importable originals whose warp fragments read the corrected coordinate. Of those, 97 match and 18 still diverge. Two checkpoints gained passes and none lost a pass. *Flexi, martin + geiss – dedicated to the sherwin maxawow* gained frame 90 and now matches all five; *shifter – liquid circuitry* gained frame 30. The corpus totals are 490 matches, 44 divergences and 18 import failures. [Replay transitions](cohort-outcomes.json) · [Current corpus](corpus.json)

Each row starts a new 120-frame playback on the Apple M4 Pro. The native attachments were substituted immediately before the final draw. Readback verified every uploaded byte. A pixel is an outlier if any RGB channel differs by more than 16. The qualification limits are mean RGB error ≤3, outlier fraction ≤3%, and active-mask precision and recall ≥0.9.

| Native textures substituted | Mean RGB error | Pixels outside tolerance | Result |
| --- | ---: | ---: | --- |
| Neither | 3.76227 | 6.4184% | Fail |
| Main only | 2.94401 | 5.8738% | Fail |
| Blur level 1 only | 1.23577 | 1.9680% | Pass |
| Both | 0.00484 | 0% | Pass |

The blur input carries enough error to account for the failed composite checkpoint. Main contributes as well. [Independent substitutions and readback hashes](substitutions.json)

## Where the blur input acquired the error

With the native warp output fed into Widmo’s horizontal blur, three of the horizontal pass's pixels differed by one channel level. The vertical pass left one differing blur texel, also one level. With the native incoming feedback texture and previous blur levels 1 and 3 fed to the warp, 66 warp pixels differed, with a maximum error of two. Ordinary warp output on frame 120 had thousands of outliers. This localizes most of the error to accumulation across frames. [Attachment measurements and substitutions](stages.json)

Frame 1 matched at all measured attachments. On frame 2, supplying all three native inputs left seven one-level differences in the warp's green channel. The noise RGB probe matched. We exposed original UV, transformed UV, their mix and the green sampling position from the original shader. A diagnostic frame equation enabled each output on the second draw only. Its frame-one warp and frame-two incoming texture were byte-identical to those of the original.

## Verified coordinate difference

The native original UV starts with the stored 32-bit mesh position in clip space. The vertex shader converts that position back to texture coordinates, then adds the half-texel offset. Widmo used the row index divided by 24 directly. The intermediate clip-space conversion changes low-order bits. Using the native operation order cleared all 28,800 pixel differences in the amplified original-coordinate probe, across 45 full rows. The mixed-coordinate probe improved from 42,071 differing pixels to 32,463. Its discontinuous fractional encoding amplifies tiny coordinate differences and is not an ordinary display error. [Matched-input coordinate probes](warp-coordinates.json)

An independent fixture exposes the low bits of the warp's original Y coordinate through the normal preset import path. The prior renderer had mean RGB error 10.3025 and 12% outliers. The corrected renderer matched all five native reference frames exactly. [Fixture](../../fixtures/warp-original-rows.milk) · [Native frame](fixture/1.png)

On the original, ordinary frame 120 improved to mean RGB error 3.76009 and 6.3945% outliers. It still fails. With matched inputs, the seven early green-channel differences persisted; by frame 120 the differing warp pixel count fell from 66 to 61. The next control is to supply native transformed UVs with the original UV correction retained and compare the frame-two displaced green sample. [Corrected stage measurements](corrected-stages.json)

## Reproduction

Use the 640 × 400 pinned projectM reference, preset pack and synthetic input from the preceding [frame-30 study](../distant-point/RESULTS.md). Start from Widmo commit 854c3a8 for prior measurements. Set WORK to a new absolute directory. Use the eight-composites instrumented projectM source with its frame-60 GIRLIE_CONTROL hook in place, then apply native.patch with `patch -p1` and rebuild the reference library. Set `DISTANT_TRACE="$WORK/native"`, `WIDMO_TRACE="$WORK/native/signals"` and `WIDMO_TEXTURE_DIR` to the Widmo assets directory. Run the native reference on the unmodified original. The capture contains frames 1, 2, 3, 119 and 120. Verify the frame-120 PPM and blur1 attachment against the preceding study.

For the split experiment use the browser patch from eight-composites and copy control.spec.js.in into the playground browser test directory with a .spec.js extension. Use the same cases.json shape, native frame-120 textures and reference as in the preceding frame-120 control. For the stage experiments use stages.patch instead (`git apply --unidiff-zero`); rebuild the playground before measuring. Place stages.spec.js.in in the browser test directory. Set COMPOSITE_ROOT to WORK with cases.json pointing to the original. The probe writes native and browser stage metrics alongside the captures.

Run `python3 coordinates.py REFERENCE ORIGINAL WORK` from the repository root using absolute paths to the script and arguments. A reference runner ending after its second draw suffices. Use terms.spec.js.in for the resulting WORK/coords/cases.json with COMPOSITE_ROOT set to WORK/coords. Use a fresh uninstrumented build for corpus qualification. The affected selection checks generated warp fragment reads of the original-coordinate varying, excluding its unused declaration.
