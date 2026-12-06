# Original MilkDrop preset compatibility

**Current corpus.** *Ouboros (Metal Finish 2)* now matches projectM at all five checkpoints and passes all 120 consecutive frames, and its first 47 frames match byte for byte. projectM rounds a product before adding it to a term that varies, as in the sample coordinate `uv_echo + grad2*texsize.zw`, and fuses it only with a constant term. Chrome's Metal compiler fused both, and Widmo now rounds the product first. Replaying the 229 importable originals whose shaders change gained 11 checkpoints and lost 0. Four originals now match at all five checkpoints, byte-identical checkpoints rose from 462 to 487 and mean RGB error fell from 0.2841 to 0.2287. Across 552 originals, 522 match, 19 diverge visually and eleven fail original-byte import. [Product-sum trace and replay](ouboros-product-sums/RESULTS.md) · [Current ledger](ouboros-product-sums/corpus.json)

**Dot ties.** Frame 7 of *Ouboros (Metal Finish 2)* now matches projectM byte for byte, and its first seven frames all match. One of its custom-wave dots lay exactly on a 1/256-pixel tie at a column boundary; projectM rounded the tie up and Widmo rounded it to even. Widmo now snaps classic and custom-wave dots as measured on the reference GPU: ties round up in x and down in y, counted from the top. A sweep of 54,324 dots placed on and around ties showed the rule's limit: it predicts every row, but within one float32 ulp of a tie projectM's column depends on screen position, and 336 columns differ. Custom waves now also smooth thin lines and dots in projectM's order. Replaying the 196 importable originals with classic dots or custom waves that are not thick lines gained 0 checkpoints and lost 0, and byte-identical checkpoints rose from 457 to 462. Across 552 originals, 518 match, 23 diverge visually and eleven fail original-byte import. [Dot-tie trace and replay](ouboros-dot-ties/RESULTS.md) · [Dot-tie ledger](ouboros-dot-ties/corpus.json)

**Scaled cosine.** Frame 4 of *Ouboros (Metal Finish 2)* now matches projectM byte for byte, and its first six frames all match. projectM rounds a cosine before a literal multiplies it, and Widmo now does too instead of letting Metal fold the literal into the cosine. Replaying the 38 importable originals whose shaders change gained 0 checkpoints and lost 0, and byte-identical checkpoints rose from 453 to 457. Across 552 originals, 518 match, 23 diverge visually and eleven fail original-byte import. [Scaled-cosine trace and replay](ouboros-scaled-cosine/RESULTS.md) · [Scaled-cosine ledger](ouboros-scaled-cosine/corpus.json)

**Mirrored offset.** Frame 3 of *Ouboros (Metal Finish 2)* now matches projectM byte for byte, and over 120 consecutive frames it passes 91 instead of 56. projectM rounds a sum that ends with a literal, such as the mirrored coordinate `(uv - 0.5) * -1 + 0.5`, before adding a term without a literal, while it folds two literals together. Widmo now observes such sums only in the first case. Replaying the 86 importable originals whose shaders change gained 2 checkpoints and lost 0, and byte-identical checkpoints rose from 451 to 453; *Flexi - the distant point between* lost byte identity at frame 1 but still matches. Across 552 originals, 518 match, 23 diverge visually and eleven fail original-byte import. [Mirrored-offset trace and replay](ouboros-mirrored-offset/RESULTS.md) · [Mirrored-offset ledger](ouboros-mirrored-offset/corpus.json)

**Per-pixel radius and angle.** *Bmelgren & Krash - Rainbow Orb Peacock (Lonely Signal Gone Mad Mix)* now matches projectM at all five checkpoints, and *martin - unholy amulet* now matches byte for byte at all five. projectM gives per-pixel equations the float32 `hypotf` and `atan2f` of each vertex’s float32 aspect-scaled coordinates, and Widmo now supplies the nearest float32 radius and angle instead of float64 values. macOS `atan2f` still returns the neighbouring float32 at 52 of 825 vertices at 640 × 400. Replaying the 214 importable originals whose per-pixel equations name `rad` or `ang` gained 3 checkpoints and lost 0, and byte-identical checkpoints rose from 440 to 451. Across 552 originals, 518 match, 23 diverge visually and eleven fail original-byte import. [Radius and angle controls and replay](per-pixel-polar/RESULTS.md) · [Per-pixel ledger](per-pixel-polar/corpus.json)

**Warp mesh.** Frame 3 of *Ouboros (Metal Finish 2)* now matches projectM byte for byte. projectM evaluates the zoom exponent’s power and the warp sines in its warp vertex shader, in float32, from float32 vertex radii, and Widmo now does the same instead of computing them in float64 on the CPU. Replaying all 541 importable originals gained 1 checkpoint and lost 0. *blarfff [Zebra puke mash-up by Stahlregen]* now matches at all five checkpoints, and byte-identical checkpoints rose from 431 to 440. Across 552 originals, 517 match, 24 diverge visually and eleven fail original-byte import. [Warp-mesh trace and replay](ouboros-warp-mesh/RESULTS.md) · [Warp-mesh ledger](ouboros-warp-mesh/corpus.json)

**Composite grid.** Frame 2 of *Ouboros (Metal Finish 2)* now matches projectM byte for byte. projectM draws every composite shader over a float32 grid in bottom-up row order, and bilinear filtering turns last-bit differences in the interpolated coordinates into different samples. Widmo now draws the same grid in the same order. Replaying all 541 importable originals gained 0 checkpoints and lost 0, and byte-identical checkpoints rose from 359 to 431. Across 552 originals, 516 match, 25 diverge visually and eleven fail original-byte import. [Composite-grid trace and replay](ouboros-composite/RESULTS.md) · [Composite-grid ledger](ouboros-composite/corpus.json)

**Custom-wave dot cells.** *Faceless Frog [rmx]* and *moonlight splash* now match projectM at all five checkpoints, and the main image of *Ouboros (Metal Finish 2)* matches at frame 2. projectM moves custom-wave dots to the same measured cells as classic dots, and Widmo now does too. Replaying the 72 renderable originals with an enabled dot slot gained 6 checkpoints and lost 0. Across 552 originals, 516 match, 25 diverge visually and eleven fail original-byte import. [Dot-cell trace and replay](ouboros-dots/RESULTS.md) · [Dot-cell ledger](ouboros-dots/corpus.json)

**Blur named in a comment.** Frame 1 of *Ouboros (Metal Finish 2)* now matches projectM byte for byte. projectM allocates blur when shader text names it, even inside a comment, and drops the overlays on the frame it allocates. The startup mask now follows the same search. Replaying the four affected originals gained 1 checkpoint and lost 0. *Ouboros* still diverges from frame 28. Across 552 originals, 514 match, 27 diverge visually and eleven fail original-byte import. [Comment-only blur trace](ouboros-blur/RESULTS.md) · [Comment-blur ledger](ouboros-blur/corpus.json)

**Floor for `int()`.** *antagonizing beat detection codes* now matches projectM at all five checkpoints. projectM registers the EEL function `int()` as `floor`, and the equation evaluator now rounds negative fractions down too. Replaying the 75 renderable originals that call it gained 4 checkpoints and lost 0. Across 552 originals, 514 match, 27 diverge visually and eleven fail original-byte import. [Native controls and replay](int-floor/RESULTS.md) · [`int()` ledger](int-floor/corpus.json)

**Integer remainder.** *astral projection* and *braggadocio* now match projectM at all five checkpoints. projectM converts each remainder operand with C's 32-bit integer cast, which clamps out-of-range values on arm64, and the equation evaluator now does the same. Replaying the 270 renderable originals that use the operator gained 4 checkpoints and lost 0. Across 552 originals, 513 match, 28 diverge visually and eleven fail original-byte import. [Remainder trace and replay](astral-remainder/RESULTS.md) · [Remainder ledger](astral-remainder/corpus.json)

**Literal less two sampled terms.** *Fractopia Kaleidoscope* now matches the native warp byte for byte at frame 4, with projectM’s history and blur held fixed. projectM regroups a literal less two sampled terms, and the translator now does the same. Replaying the 22 originals whose shader code changed at five checkpoints gained 0 passes and lost 0. Across 552 originals, 511 match, 30 diverge visually and eleven fail original-byte import. [Frame-4 trace and replay](fractopia-frame4/RESULTS.md) · [Frame-4 ledger](fractopia-frame4/corpus.json)

**Warp rotation.** *Fractopia Kaleidoscope* now matches the native warp byte for byte through frame 3. Replaying all 541 renderable originals at five checkpoints gained 5 passes and lost 0. Across 552 originals, 511 match, 30 diverge visually and eleven fail original-byte import. [Rotation trace and replay](fractopia-warp/RESULTS.md) · [Rotation ledger](fractopia-warp/corpus.json)

**Deep blur.** *predator-prey-spirals* and *smashing fractals* now match projectM at all five checkpoints. *Fractopia Kaleidoscope* retains all five. Correcting horizontal accumulation at blur levels 2 and 3 and viewport coordinate precision gained two checkpoint passes across 309 replayed originals, with zero losses. Of 552 originals, 509 match, 32 diverge visually and 11 fail original-byte import. [Blur trace and replay](deep-blur/RESULTS.md) · [Deep blur ledger](deep-blur/corpus.json)

**Main-image blur.** *Pastel Primer* passes all five projectM checkpoints after correcting the horizontal blur over the main image. The frame-9 blur caused its ten frame-10 warp differences. The warp now matches byte for byte through frame 30. Across 189 replayed originals, the renderer gained six passing checkpoints and lost none. Of 552 originals, 507 match, 34 diverge visually and 11 fail original-byte import. [Blur trace and five-checkpoint replay](pastel-horizontal-blur/RESULTS.md) · [Main-image blur ledger](pastel-horizontal-blur/corpus.json)

**Frame-6 warp.** Rounding the scaled blur displacement cleared all four frame-6 warp pixels in *Pastel Primer*. The warp matches through frame 9, and frame 30 now passes the standard image comparison. One original emitted different shader code across the 541 renderable originals. Its five-checkpoint replay gained one checkpoint and lost none. Across 552 originals, 505 match, 36 diverge visually and eleven require repaired copies. [Sampling evidence and replay](pastel-warp-displacement/RESULTS.md) · [Frame-6 ledger](pastel-warp-displacement/corpus.json)

**Frame-4 warp.** Correcting warp-coordinate rounding clears all nine frame-4 pixels in *Pastel Primer*. Frame 5 also matches byte for byte. At frame 30 the out-of-tolerance share falls from 43.69% to 18.37%, while the three later checkpoints have more out-of-tolerance pixels. All 25 replayed checkpoints retain their classifications. Across 552 originals, 505 match, 36 diverge visually and eleven require repaired copies. [Sampling controls and replay](pastel-warp-address/RESULTS.md) · [Frame-4 ledger](pastel-warp-address/corpus.json)

**Earlier frame-4 investigation.** The nine *Pastel Primer* warp texels persist with matching prior history and blur. Targeted float and texture-sample probes narrow the discrepancy, while two rounding controls leave the output unchanged. The 505/36/11 corpus classification remains at the preceding renderer commit. [Measured pixels and open cause](pastel-frame4/RESULTS.md)

**Frame-3 warp.** In *Pastel Primer*, rounding the scaled UV offset before accumulation cleared the six frame-3 warp texels and restored byte-identical retained history through frame 3. All 70 affected checkpoints kept their classifications. Across 552 originals, 505 match, 36 diverge visually and eleven require repaired copies. [Draw trace and replay](pastel-warp-offset/RESULTS.md) · [Frame-3 ledger](pastel-warp-offset/corpus.json)

**Startup draw target.** The nine startup pixels in the *Pastel Primer* diagnostic match when the comparison uses projectM’s bound draw target. All 32 controlled RGBA images match. Replaying all 101 affected originals reproduced every checkpoint measurement. The ledger records 505 matches, 36 visual divergences and eleven original-byte rejections. [Draw trace and playback evidence](pastel-draw-target/RESULTS.md) · [Startup ledger](pastel-draw-target/corpus.json)

**Framebuffer orientation.** Drawing thick custom lines in the native framebuffer orientation cleared all 42 measured edge differences and matched all 4,088 fresh held-out masks. Of 101 replayed originals, four gained a full match. The corpus now has 505 matches, 36 visual divergences and eleven original-byte rejections. [Edge grouping and replay](custom-wave-orientation/RESULTS.md) · [Orientation ledger](custom-wave-orientation/corpus.json)

**Segment 842 replay.** Segment 842 in *Pastel Primer* now matches projectM in both measured thick-line copies. Across all 101 affected originals, all 505 checkpoint classifications held. The corpus has 501 matches, 40 visual divergences and eleven original-byte rejections with verified repairs. [Edge controls and ordinary playback](segment-842/RESULTS.md) · [Segment 842 ledger](segment-842/corpus.json)

**Waveform precision replay.** Across 541 renderable originals, 501 pass all five checkpoints and 40 diverge. All eleven remaining originals have verified recovery copies available through upload and drop. [Waveform ledger](pastel-wave-inputs/corpus.json) · [Waveform measurements](pastel-wave-inputs/RESULTS.md) · [Recovery evidence](import-recovery/RESULTS.md)

**501 of 541 renderable originals match all five projectM checkpoints.** The full 552-file replay records 40 visual divergences and 11 originals rejected by both engines. Correcting shader remainder grouping and preserving infinite border-color registers fixed four originals. [Full replay and diagnostic controls](shader-remainder/RESULTS.md) · [Remainder ledger](shader-remainder/corpus.json)

**497 of 552 originals match all five projectM checkpoints.** Correcting warp translation clears the first ordinary feedback difference in *gentle happiness*. Frames 30 and 60 now pass. Six originals were replayed, gaining two passing checkpoints and losing none. [First draw and ordinary replay](gentle-warp-translation/RESULTS.md) · [Warp translation ledger](gentle-warp-translation/corpus.json)

**497 of 552 originals match all five projectM checkpoints.** Preserving the first product in a chained tangent argument cleared all eight remaining texels in the held-input frame-3 warp of *gentle happiness*. Ordinary playback still diverges at four checkpoints. All 70 checkpoint classifications held across 14 replays. [Controlled and ordinary results](gentle-product/RESULTS.md) · [Chained-product ledger](gentle-product/corpus.json)

**497 of 552 originals match all five projectM checkpoints.** Preserving the decoded blur value cleared four of twelve frame-3 warp texels in *gentle happiness*. With the same argument, WebGPU and projectM produced identical tangents across the frame. [Tangent controls and ordinary playback](gentle-tangent/RESULTS.md) · [Blur rounding ledger](gentle-tangent/corpus.json)

**Import recovery.** All eleven original files rejected by Widmo also failed native load. Separate repaired copies passed all 55 checkpoints. The original MilkDrop 2 loader confirms all eleven repairs, including Starover. [Recovery tool, evidence and original-byte status](import-recovery/RESULTS.md)

**497 of 552 originals match all five projectM checkpoints.** With native history and blur fixed, correcting the RGB evaluation order made both RGB and luminance bit-exact across frame 3 of *gentle happiness*. Twelve output texels still differ by one level after blur modulation. All 75 checkpoint classifications held across 15 originals. [Float captures and ordinary replay](gentle-texels/RESULTS.md) · [Frame-3 ledger](gentle-texels/corpus.json)

**497 of 552 originals match all five projectM checkpoints.** The first feedback difference in *gentle happiness* occurs in the frame-1 warp. Matching the native mesh radius cleared one of two differing texels. With native history and blur supplied, the frame-30 warp had zero outliers. Across 32 ordinary replays all 160 checkpoint classifications held. [Thirty-frame feedback trace](gentle-feedback/RESULTS.md) · [Feedback ledger](gentle-feedback/corpus.json)

**497 of 552 originals match all five projectM checkpoints.** Correcting endpoint coverage cleared the final two frame-2 waveform pixels in *gentle happiness*. Frame 30 improved from 12.87% to 10.07% outliers. All 275 checkpoint classifications held across 55 replays. [Directed segment controls and ordinary playback](spiro-endpoints/RESULTS.md) · [Endpoint ledger](spiro-endpoints/corpus.json)

**497 of 552 originals match all five projectM checkpoints.** Correcting horizontal line coverage in the centered-spiro waveform cleared 30 of 32 differing frame-2 pixels in *gentle happiness*. Across 55 ordinary replays, all 275 checkpoint classifications held. [Controlled draws and five-checkpoint measurements](spiro-line-rows/RESULTS.md) · [Horizontal-line ledger](spiro-line-rows/corpus.json)

**497 of 552 originals match all five projectM checkpoints.** Drawing each shape instance’s fill and outline together brought *dots (layered)* and *LSD Zoomtunnel* within tolerance. Across 19 replays, six checkpoints gained passes and zero lost a pass. There are 44 visual divergences and 11 import failures. [Frame-30 controls and draw evidence](dual-composite/RESULTS.md) · [Shape-order ledger](dual-composite/corpus.json)

**495 of 552 originals match all five projectM checkpoints.** Of the final 18 import failures, seven now render and five match. The other eleven also fail to load in the pinned native reference. The corpus has 46 visual divergences. [Native audit and hardware replay](final-imports/RESULTS.md) · [Final-imports ledger](final-imports/corpus.json)

**490 of 552 originals match all five projectM checkpoints.** Correcting the warp mesh’s original texture coordinates gained two checkpoint passes across 115 replays, including a full match for *dedicated to the sherwin maxawow*. There are 44 remaining visual divergences and 18 import failures. [Frame-120 texture substitutions and warp controls](distant-history/RESULTS.md) · [Warp-coordinate ledger](distant-history/corpus.json)

**489 of 552 originals match at all five checkpoints.** Sharing the composite coordinate aliases gained 15 passing checkpoints across 21 replays and lost zero. The remaining corpus has 45 visual divergences and 18 import failures. [Frame-30 blur controls](distant-point/RESULTS.md) · [Frame-30 ledger](distant-point/corpus.json)

**487 of 552 originals match at all five checkpoints.** *organic light* gained five passes after matching the reference driver’s treatment of its unwritten shader phase. The remaining corpus has 47 visual divergences and 18 import failures. [Frame-one controls](organic-light/RESULTS.md) · [Organic light ledger](organic-light/corpus.json)

**486 of 552 originals match at all five checkpoints.** Feeding native textures into eight composites isolated a shader precedence difference in *what to do [Phat edit]*. Its four failing checkpoints now pass. The remaining corpus has 48 visual divergences and 18 import failures. [Controlled replays](eight-composites/RESULTS.md) · [Composite batch ledger](eight-composites/corpus.json)

**485 of 552 originals match projectM at all five checkpoints.** The shared importer and shader changes gained 54 full matches and 279 passing checkpoints. Of the remaining originals, 49 render with differences, seven still fail import despite loading in projectM, and 11 are also rejected by projectM. [Batch evidence](remaining-originals/RESULTS.md) · [Previous corpus ledger](remaining-originals/corpus.json)

Changing only the viewport Y origin made the passing grid-phase ranges disjoint on 12 of 18 archived segments. Y = 128, slot 0 has a verified positive gap of 25/16384 of a grid cell. [Exact ranges and native coverage witness](outline-origin-conflict/RESULTS.md)

Across three adjacent cells, the fixed endpoint pair switched at far-Y offsets −165 and +163. One grid phase fit both local boundaries, but every phase in that range failed elsewhere on the archived scans. [Native brackets and phase transfer](outline-far-neighbors/RESULTS.md)

ProjectM preserved the failing outline pair’s horizontal/vertical split at every one of 327 representable far-Y positions inside a single predicted grid cell. The upper input switched at the first position above it. [Exhaustive far-endpoint sweep](outline-far-cell/RESULTS.md)

Across nine viewport calculations, only the 25-bit product reproduced one of the seven remaining outline switches. It also introduced a false switch at the alternate origin. [Operation orders, controls and all 36 absolute positions](outline-operation-order/RESULTS.md)

At all seven remaining staged-product misses, projectM selected different outline axes for adjacent inputs with identical rounded viewport products. All 23 control pairs kept their axis. [Paired native captures and product bits](outline-residual-pairs/RESULTS.md)

Rounding the viewport product recovered both native positions for six of eight prior shift misses. Across all 18 segments it improved exact pairs from three to 13, with seven individual switches still one input late. [Staged product measurements](outline-product-rounding/RESULTS.md)

On 18 fresh segments crossing framebuffer Y = 64, 128 and 256, the preregistered final-rounding model predicted 10 signed threshold shifts and three pairs of absolute switch positions. [Blind predictions and native measurements](outline-blind-y/RESULTS.md)

Scanning 17 viewport Y origins located two one-float32-step outline threshold shifts on sheet 521, tile 170. Both occurred as the moving endpoint crossed framebuffer Y = 128. [Adjacent threshold pairs and repeated native captures](outline-origin-staircase/RESULTS.md)

Integer viewport shifts changed five of 640 native outline axis decisions. All five were start-Y or end-Y placements of one segment. [Shifted viewport measurements](outline-viewport-origin/RESULTS.md)

Preserving all viewport product bits matched 3 of 32 measured outline boundaries and selected the wrong axis on 77 of 2,880 fresh placements. On tile 51, extending the quad caps restored the missing sample but overcovered nearby controls. [Viewport calculation and endpoint evidence](outline-viewport-bits/RESULTS.md)

Moving a single original start coordinate by one float32 step localized eight of the nine held-out outline failures. Six native switches distinguish inputs already collapsed by the staged viewport multiplication. [Independent endpoint sweeps and verified thresholds](outline-endpoint-thresholds/RESULTS.md)

Reversing the endpoints of all nine held-out outline failures produced byte-identical native coverage. The same forced axis matched each segment in both traversal orders. [Paired native and hardware replay](outline-direction/RESULTS.md)

For the three near-diagonal counterexamples, separately rounding viewport products reproduced all 1,542 sampled translation decisions. Nine fresh placements contradicted the revised rule. [Measured transitions and validation](outline-axis-transitions/RESULTS.md)

Rounding outline endpoints to a 1/256-pixel grid cleared the known *girlie affairs* outline outliers. Three held-out rotations or placements selected a contradicted axis. The candidate remains experimental. [4,320-segment native sweep and hardware controls](outline-axis-sweep/RESULTS.md)

In *girlie affairs*, two near-diagonal outline edges account for all four frame-30 shape outliers. Native vertices cleared two. Matching edge 4’s rasterization axis cleared the other two. Native coverage blended through WebGPU stayed within one channel level throughout the six draws. [Per-pixel attribution and controls](girlie-outline-edges/RESULTS.md)

Shape 0’s frame-30 fill in *girlie affairs* matched every native byte on identical inputs. Its outline introduced four outliers. Replacing those four pixels alone reduced frame-60 outliers by 4,585. Disabling the outline in both engines cleared the five-checkpoint gate for the modified preset. [Controlled draws and paired replay](girlie-shape/RESULTS.md)

In *girlie affairs*, a single near-diagonal motion-vector segment produced both frame-2 outliers. Replacing the full motion draw on frame 2 gave identical displayed image hashes at every standard checkpoint. [Endpoint controls and causal replay](girlie-motion/RESULTS.md)

At frame 60 of *girlie affairs*, replacing main feedback alone left 7,406 displayed outliers and replacing blur alone left 9,822. Supplying their common native warp input cleared all displayed outliers. Ordinary playback retains the frame-60 mismatch. [Five controlled draws and ordinary replay](girlie-composite/RESULTS.md)

Per-pixel domain errors and native unordered comparisons brought five originals within tolerance. Across 17 replays, ten checkpoints gained a pass and zero lost one. **431 match, 54 diverge and 67 fail import.** [Warp and clamp evidence](warp-domain/RESULTS.md) · [Warp-domain baseline](warp-domain/corpus.json)

Matching projectM’s built-in waveform point coverage and retaining its filtered PCM tail brought seven more originals within tolerance. All 120 consecutive frames passed for *Snapshot Of Space*. Across 189 originals, 13 checkpoints gained a pass and zero lost one. **426 match, 59 diverge and 67 fail import.** [Draw controls and ordinary replay](spiro-point-cells/RESULTS.md) · [Waveform corpus ledger](spiro-point-cells/corpus.json)

Textured shapes now sample feedback with projectM’s per-instance filter and address modes. At all five checkpoints, 22 more originals match. Across 162 replays, 77 checkpoints gained a pass and every previous pass held. **419 match, 66 diverge and 67 fail import.** [Frame-by-frame controls and fixtures](shape-sampler/RESULTS.md) · [Textured shape ledger](shape-sampler/corpus.json)

Custom waveform sample positions now follow projectM’s float32 evaluation order. Four more originals pass all five checkpoints. Across 209 replays, 12 checkpoints gained a pass and every previous pass held. **397 match, 88 diverge and 67 fail import.** [Sample-position controls and replay](wave-sample-position/RESULTS.md) · [Wave sample position ledger](wave-sample-position/corpus.json)

Computing motion-vector coverage from each pixel center and the original endpoints reduced the frame-79 motion outliers in Inferno and Quicksand. Across all 142 affected originals, every five-checkpoint classification held. **393 match, 92 diverge and 67 fail import.** [Controlled sweep and qualification](noise-mq/motion-edge-sweep/RESULTS.md) · [Motion-vector corpus ledger](noise-mq/motion-edge-sweep/corpus.json)

Frame-79 endpoint and blend controls localized Inferno and Quicksand’s first visible motion-vector differences to smooth-line coverage. [Native and hardware WebGPU measurements](noise-mq/motion-79/RESULTS.md)

The three newly rendered MQ presets show two earlier sources of warp error. At the first visible warp, supplying native post-motion history eliminated all RGB outliers in all three. [First visible draw measurements](noise-mq/first-draw/RESULTS.md)

Medium-quality 2D noise cleared the first diagnostic in five originals. Three now render, with seven of 15 checkpoints passing. All seven passes were black frames. Across 552 originals, **393 match, 92 render with differences and 67 fail import**. [Texel verification, sampler controls and replay](noise-mq/RESULTS.md) · [MQ binding ledger](noise-mq/corpus.json)

Grouped scalars in warp multiplication cleared the closing-parenthesis diagnostic in five originals. *Crysal Storm* matched all five checkpoints. The other four now reach the medium-quality noise sampler. Across 552 originals, **393 match, 89 render with differences and 70 fail import**. [Native operand controls and replay](shader-parentheses/RESULTS.md) · [Grouped-scalar ledger](shader-parentheses/corpus.json)

Frame darken and its coupled final-filter registers admitted *Ocean of Light* and *Altars of Harlequin’s Madness*. Both matched all five checkpoints. Across 552 originals, **392 match, 89 render with differences and 71 fail import**. [Native register and draw controls](animated-darken/RESULTS.md) · [Animated-darken ledger](animated-darken/corpus.json)

Animated invert admitted *Pointfield 09* and *PeopleWhoEatAcid*. Both matched all five checkpoints. A third writer, *Ocean of Light*, remains blocked at animated darken. Across 552 originals, **390 match, 89 render with differences and 73 fail import**. [Native final-draw controls](animated-invert/RESULTS.md) · [Animated-invert ledger](animated-invert/corpus.json)

Animated gamma admitted five originals. Four matched at all five checkpoints and one diverged at frame 120. Across 552 originals, **388 match, 89 render with differences and 75 fail import**. [Native clamp and draw controls](animated-gamma/RESULTS.md) · [Animated-gamma ledger](animated-gamma/corpus.json)

Eight of the 80 Widmo import failures also fail to load in projectM 4.1.3. Both parsers reject the token after a numbered entry splits the identifier is_beat. All eight single-boundary control copies rendered natively through frame 120. The visual totals remain **384 matched, 88 divergent and 80 import failures**. [Native rejection ledger and register controls](beat-equations/RESULTS.md) · [Machine-readable outcomes](beat-equations/outcomes.json)

Multi-image shader bindings admitted six originals. Five match at all five checkpoints. The full replay of all 472 imports preserved the measurements for every previous import. Across 552 originals, **384 match, 88 render with differences and 80 fail import**. [Three-image controls and lifecycle evidence](multi-images/RESULTS.md) · [Multi-image corpus ledger](multi-images/corpus.json)

Opaque-black missing images, 1×1 texture sizes and explicit-level blur reads admitted ten originals. Eight matched all five checkpoints. All 146 previously imported originals affected by the shader change reproduced their prior measurements. Across 552 originals, **379 match, 87 render with differences and 86 fail import**. [Native alpha control and replay](missing-images/RESULTS.md) · [Missing-image corpus ledger](missing-images/corpus.json)

The native binding audit covered all 23 originals blocked first by missing textures or multiple named images. Eleven sampled a placeholder and seven used two noise textures in the same stage. Two composite shaders fell back after native compilation diagnostics. The probe preserved all 115 native checkpoint images byte for byte. [Binding census and reproduction](texture-bindings/RESULTS.md)

Counted shader loops, scalar integer arithmetic, shader comparisons and projectM’s single-ampersand EEL behavior admitted 45 originals. Replaying all 456 imports yielded **371 matches, 85 rendered divergences and 96 import errors**. Every previously passing checkpoint held. [Native controls and cohort results](loops-and/RESULTS.md) · [Counted-loop corpus ledger](loops-and/corpus.json)

Matching the fixed FFT window corrected all five controlled rotation mismatches. Four of the five originals pass every checkpoint. Replaying all 411 importable originals gained 46 passing checkpoints and lost 0. Across 552 originals, **342 match, 69 render with differences and 141 fail import**. [Frame Q traces and GPU evidence](rotation-q/RESULTS.md) · [Rotation batch ledger](rotation-q/corpus.json)

Correcting the viewport aspect supplied to frame equations recovered seven five-checkpoint matches. The 28-original replay gained 29 passing checkpoints and lost zero. The corpus now has **320 matches, 91 rendered divergences and 141 import errors**. [Fixed-texture warp measurements](warp-aspect/RESULTS.md) · [Aspect batch ledger](warp-aspect/corpus.json)

Separating the frame and pixel EEL registers recovered seven of the 22 warp mismatches. All 411 importable originals were replayed at all five checkpoints. The change gained 25 passing checkpoints and lost zero. Across 552 originals, **313 match, 98 render with differences and 141 fail import**. [Warp controls and ordinary replay](warp-inputs/RESULTS.md) · [Pixel register batch ledger](warp-inputs/corpus.json)

A first-draw census of all 106 visual misses found 29 custom-shape cases. Matching native smooth outline coverage gained three passing checkpoints across 197 affected originals and lost zero. The collection now has **306 matches, 105 rendered divergences and 141 import errors**. [First draws, equal-history controls and replay](draw-census/RESULTS.md) · [Draw census ledger](draw-census/corpus.json)

Motion-vector line coverage recovered 22 originals. All four controlled originals pass the five standard checkpoints. Across the 125 affected originals, 58 checkpoints gained a pass and zero lost one. The corpus now has **305 matches, 106 rendered divergences and 141 import errors**. [Native controls and replay](motion-vectors/RESULTS.md) · [Motion-vector batch ledger](motion-vectors/corpus.json)

Mode-4 waveform rasterization recovered nine originals, including all four Goody feedback cases. The 28-original replay gained 13 passing checkpoints and lost zero. Across 552 originals, **283 match, 128 render with differences and 141 fail import**. [Matched-history traces and native controls](feedback-growth/RESULTS.md) · [Waveform batch ledger](feedback-growth/corpus.json)

Composite blur sampling and overlapping border geometry recovered 8 originals. The replay covered all 411 imports and preserved all 265 previous matches. Across 552 originals, **274 match, 137 render with differences and 141 fail import**. [Draw traces and full replay](one-checkpoint/RESULTS.md) · [Single-checkpoint ledger](one-checkpoint/corpus.json)

The shader-input batch reached 45 originals and added ten five-checkpoint matches. Across 552 originals, **265 match, 146 render with differences and 141 fail import**. [Combined controls and replay](shader-inputs/RESULTS.md) · [Shader-input corpus ledger](shader-inputs/corpus.json)

Echo alpha and orientation equations admitted eleven originals. Six match all five checkpoints. Across 552 originals, **255 match, 140 render with differences and 157 fail import**. [Echo controls and replay](echo-alpha-orientation/RESULTS.md) · [Echo alpha and orientation ledger](echo-alpha-orientation/corpus.json)

Video-echo zoom equations admitted five originals. Four match all five checkpoints. Across 552 originals, **249 match, 135 render with differences and 168 fail import**. [Echo controls and replay](echo-zoom/RESULTS.md) · [Echo zoom ledger](echo-zoom/corpus.json)

Waveform-mode equations admitted ten originals, including eight five-checkpoint matches. Across 552 originals, **245 match, 134 render with differences and 173 fail import**. [Waveform controls and replay](wave-mode/RESULTS.md) · [Waveform-mode ledger](wave-mode/corpus.json)

High-quality 2D noise admitted five originals. Across 552 originals, **237 match, 132 render with differences and 183 fail import**. [HQ texture and replay evidence](noise-hq/RESULTS.md) · [High-quality noise ledger](noise-hq/corpus.json)

Static custom blur ranges admitted three originals. Two match projectM at all five checkpoints. Across 552 originals, **237 match, 127 render with differences and 188 fail import**. [Blur range controls and replay](custom-blur-ranges/RESULTS.md) · [Blur range ledger](custom-blur-ranges/corpus.json)

Shader tangent support cleared the first diagnostic for 21 originals. Three more render through frame 120. Across 552 originals, **235 match, 126 render with visual differences and 191 fail import**. [Tangent controls and checkpoints](shader-tan/RESULTS.md) · [Shader tangent ledger](shader-tan/corpus.json)

Animated custom shapes admitted 20 originals. Fourteen match all five checkpoints. All 338 prior imports reproduced their earlier measurements. Across 552 originals, **235 match, 123 render with visual differences and 194 fail import**. [Shape controls and replay](animated-shapes/RESULTS.md) · [Animated shapes ledger](animated-shapes/corpus.json)

The feedback-alpha replay measured all 338 importable originals at all five checkpoints. That replay recorded **221 matches, 117 visual differences and 214 import errors**. All 178 earlier full matches were retained. One individual checkpoint regressed. [Replay and promotion evidence](feedback-alpha/RESULTS.md) · [Feedback-alpha corpus ledger](feedback-alpha/corpus.json)

A draw-by-draw replay of four divergent ORB presets found a shared feedback-alpha error on frame 1. An isolated blend change made all four pass frame 2. [ORB traceback and control measurements](orb-first-draw/RESULTS.md)

The volume-noise batch admitted 25 more originals. Nine passed all five checkpoints. That replay recorded **178 matches, 160 visual differences and 214 import errors**. [Volume evidence](volume-noise/RESULTS.md) · [Volume-noise corpus ledger](volume-noise/corpus.json)

The preceding scoped-shader batch imported two more originals with scoped statements or row-major matrix initializers. Both render in hardware and diverge from projectM at one or more checkpoints. Across 552 originals the ledger recorded **169 five-checkpoint matches, 144 visual divergences and 239 import errors**. [Shader batch and checkpoints](shader-scopes/RESULTS.md) · [Scoped-shader corpus ledger](shader-scopes/corpus.json)

The frame-120 traceback in *tiling the tube* located two one-level red errors in earlier warp draws. Correcting inverse zoom cleared all 92 outliers and kept frames 39 and 60 clear. All 311 importable originals were replayed. Across 552 originals the frame-120 ledger recorded **169 five-checkpoint matches, 142 visual divergences and 241 import errors**. Six originals gained a full match. [Frame-120 evidence](tiling-frame-120/RESULTS.md) · [Frame-120 corpus ledger](tiling-frame-120/corpus.json) · [Frame-39 traceback](tiling-frame-39/RESULTS.md)

The [sampler-coordinate follow-up](sampler-coordinates/RESULTS.md) measures the final two GPU preparation failures. An earlier collection comparison covers [scalar assignments and mixed-width interpolation](shader-conversions/RESULTS.md).

On 1 December 2026 we tested the 552 files in projectM's original MilkDrop collection at commit `e03b83e3338d8f1ed6cbcf908c719f249ef24288`. Before this change, the playground importer rejected every file in that revision. The reference renderer is native projectM 4.1.3 on an Apple M4 Pro. Widmo runs its independent Effect UI/WebGPU implementation in Chrome 158.0.8127.37. The two engines receive the same 48 kHz synthetic stereo samples and advance at 60 logical frames per second. [Original collection](https://github.com/projectM-visualizer/presets-milkdrop-original/tree/e03b83e3338d8f1ed6cbcf908c719f249ef24288)

| Outcome | Presets |
| --- | ---: |
| Passed every sampled frame | 77 |
| Rendered and differed at one or more checkpoints | 72 |
| Stopped in the importer | 403 |
| Total | 552 |

At 640 × 400 and DPR 1 the browser captured frames 1, 30, 60, 90 and 120. The limits are mean absolute RGB error ≤3 channel levels, ≤3% of pixels with any channel differing by more than 16, and foreground precision and recall ≥90% within two pixels. For this collection, any RGB channel above 48 counts as foreground within the 16-pixel interior margin. Empty foreground masks are recorded explicitly. 512 of the 745 checkpoints passed all image tolerances. Each of the 149 rendered presets had visible reference foreground in at least one checkpoint. [Original hashes, import diagnostics and every measured frame](originals.json)

The local First Light, afterglow, club, evolving and 003 regressions also run against all 120 native frames. The same full-sequence check covers three upstream originals selected for further verification. Airhandler and Swirlie 4 exercise recursive feedback. A Million Miles from Earth uses an animated 64-column motion-vector field. [Full-sequence measurements](sequences.json)

The delivered checkout passed strict TypeScript checking, lint, formatting, 42 unit tests and 19 hardware-browser integration tests. These include both First Light signal paths, MP3 playback, preset replacement after failure, resize, device loss and resource cleanup. The separate original-collection comparison deliberately reports its 72 visual failures. The full-sequence run used the delivered checkout. The collection run used an isolated build with identical audio, visual, GPU and file-loading sources.

[![Geiss - Swirlie 4 at frame 60 in the standalone playground](playground.png)](playground.png)

For the 2 December follow-up, see the [named-texture comparison, regression results and updated corpus counts](cell-tissue/RESULTS.md).

## EEL sigmoid · 2 December 2026

At the Flexi baseline, 14 originals first failed on a per-pixel sigmoid and one failed on a waveform-point sigmoid. Widmo now implements the two-argument function from the pinned projectM evaluator. Rescanning all 552 originals admitted 14 additional files. The fifteenth, *Flexi - supersonic*, reached an unsupported `hue_shader` reference.

All 14 new imports rendered in hardware Chrome on the M4 Pro. Ten passed the existing image limits at frames 1, 30, 60, 90 and 120. Four diverged. Combined with the preceding run’s 150 measured imports, the ledger now has **88 matched, 76 visually different and 388 import errors**. The preceding 150 results are carried forward. [Hashes, outcomes and frames for the changed inputs](sigmoid/checkpoints.json)

*3dRaGoNs & Unchained - Dragon Science* passed all 120 frames. Its worst mean RGB error was 0.00319 levels out of 255, and no pixel differed by more than 16 levels in any channel. In a separate native control, replacing the sigmoid expression with its midpoint of 0.5 raised the frame-60 error against the original native capture to 26.84 levels. [Full sequence metrics](sigmoid/dragon-science.json) · [Widmo frame 60](sigmoid/dragon-science-60.png)

To repeat the 14-preset run, use the collection commands below with `verification/classic/sigmoid/checkpoints.json` as the scan input to `corpus.ts --scan`. For the full sequence, pass the original Dragon Science preset to `corpus.ts` and enable `WIDMO_ALL_FRAMES=1` in both capture and comparison.

## Known differences

The 403 import errors record the first unsupported construct in each file. Fifty-nine stop at the shader-body grammar, including shaders with declarations before the body. Another 29 stop at shader assignments, 28 at unsupported `tex2D` forms and 20 at `texsize_noise_lq`. Supporting named textures requires the corresponding image data and sampler semantics. Finishing the shader parser alone cannot verify the resulting image.

A rendered example is `Goody - The Wild Vort`. HLSL broadcasts its scalar initializer to a three-component vector. Widmo now compiles that shader, but the first image still differs by about 14 mean RGB levels. The ledger preserves the failure. The next rendering investigation can isolate its warp, blur and composite passes at frame 1 before recursive feedback accumulates.

This measurement covers one synthetic signal, one device, one orientation and two seconds of playback. Comparing to original Winamp MilkDrop, external texture packs, other audio, longer runs and other GPU implementations requires separate evidence.

## Reproduce the collection run on macOS

Use the project toolchain in the root README, Chrome, CMake, Python 3 and Xcode Command Line Tools. Run these commands in the Widmo checkout. The upstream presets stay outside the source tree.

```sh
work=$(mktemp -d)
revision=e03b83e3338d8f1ed6cbcf908c719f249ef24288
git clone https://github.com/projectM-visualizer/presets-milkdrop-original.git "$work/presets"
git -C "$work/presets" checkout --detach "$revision"
bun verification/native/scan.ts "$work/presets" > "$work/scan.json"
bash verification/native/build.sh "$work/first-light" > "$work/build.log"
native=$(sed -n 's/^Reference executable: //p' "$work/build.log")
WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$native" --scan "$work/scan.json" "$work/presets" > "$work/capture.log"
manifest=$(sed -n 's/^Native comparison manifest //p' "$work/capture.log")
bun run build
WIDMO_RGB_MASK=1 WIDMO_MILK_CORPUS="$manifest" bunx playwright test -c apps/playground/playwright.config.ts -g 'native comparison' --output="$work/browser" --reporter=json > "$work/browser.json"
python3 verification/native/ledger.py "$work/scan.json" "$work/browser.json" "$work/browser" "$revision" > "$work/ledger.json"
```

The collection comparison exits nonzero while any preset diverges. The ledger command requires a browser outcome for every imported file. For full-sequence qualification, set `WIDMO_ALL_FRAMES=1` for both native capture and Playwright. The normal project browser suite includes two independently captured five-checkpoint fixtures, [Echo Circle](../fixtures/echo-circle.milk) and [Vector Grid](../fixtures/vector-grid.milk).

## Batch compatibility work

Group changes by rendering behaviour, for example shader declarations and assignments. Select the affected families and a known passing control in one command. The runner rescans all 552 original files, checks their hashes against the baseline, and includes every change in importability or importer diagnostic even when it falls outside the selection. It builds Widmo once and runs one Playwright suite for the importable cohort. A visual mismatch is recorded while the suite continues through the remaining files.

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/shader-batch" \
  --select 'Expected a MilkDrop shader_body|Expected shader assignment' \
  --select 'Dragon Science'
```

Use a new output directory per run. It holds the full importer scan, selected cohort, native captures, browser measurements and a **cohort-only** ledger. The summary reports how many files actually reached comparison. A nonzero exit records remaining import or visual failures, or a verification error. Pass `--full` for a fresh collection-wide comparison after shared renderer changes. A previous full ledger can be supplied with `--baseline`. The existing 120-frame qualification remains the check for sustained feedback.

The first shader batch added the projectM main-texture alias `GetPixel` and scalar `float1`. All 14 affected originals advanced to another importer diagnostic. Seven next required `GetBlur2` and two required `GetBlur3`. Dragon Science matched the native reference at all five checkpoints. This batch added zero matched presets.
