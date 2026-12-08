# Programmable MilkDrop scenes

Accepted 1 December 2026 for standalone Widmo.

## Context

AMP808 loads preset data into native projectM. Widmo previously implemented First Light’s fixed-function path. Its importer rejected nonzero pixel shader versions before reading the shader bodies. Three local Ibiza presets declare composite version 4. The fourth file, `003.milk`, declares both warp and composite version 2.

## Decision

Widmo interprets the preset. Numbered source entries are ordered numerically, and a bounded arithmetic interpreter runs frame, shape instance, mesh vertex and waveform point assignments in their respective contexts. The audio analyzer supplies six instantaneous and attenuated band values plus stereo PCM waveforms. A shader translator accepts declarations, assignments, selected intrinsics and texture reads. WebGPU validates every generated pipeline before Effect UI replaces the active scene.

The Effect UI view declares ordered passes and supplies a frame-input binding to the host. A frame warps the previous history texture, takes horizontal and vertical blur samples of that result, draws the geometry into history, and presents the authored composite. The renderer validates attachment dependencies and owns intermediate textures, bind groups, pipelines and frame buffers. Resize and scope closure release the relevant resources. Ordinary frames reuse the same binding and pipeline objects.

ProjectM’s native first blur allocation affects the initial history draw. Isolated main-texture, blur and register captures exposed this in `003.milk`. Matching this startup and the vertical texel offset in the horizontal blur pass brought its early feedback frames within the same tolerances as the rest of the sequence.

projectM decides whether to allocate blur by searching each shader's raw text, comments included, for `GetBlurN`, `sampler_blurN` or `texsize_blurN`. A preset that names a blur only in a comment still allocates it and loses its first frame's overlays. Widmo applies the same search to the startup mask and keeps rendering only the blur levels a shader samples. [Comment-only blur trace](../../verification/classic/ouboros-blur/RESULTS.md)

## Consequences

Users can switch between First Light and programmable presets through the existing picker or drop target. File errors leave the previous selection active. Shader support grows by adding language features and independently captured reference cases. The renderer’s public graph contract contains generic texture dependencies. MilkDrop parsing, coordinate conventions, blur weights and waveform semantics live in the visual package. The only native projectM executable is the offline comparator. [Corpus verification](../../verification/programmable/RESULTS.md)

## Classic presets and prior-frame reads

Classic compositions without shader bodies use the same Effect UI pass vocabulary as programmable compositions. The importer retains First Light's recorded-signal path. Classic waveform generation, spectrum sampling, EEL state, video echo, filters and preset-specific texture coordinates belong to Widmo. Audio owns the preallocated stereo spectra.

The default waveform uses the preset’s static geometry mode. Following projectM 4.1.3, the per-frame EEL context initializes its separate `wave_mode` register from `nWaveMode` before init and again before every frame. Subsequent equations in that frame can read the assigned value, including its fractional part. This register has no binding in the per-pixel context. [Waveform controls and replay](../../verification/classic/wave-mode/RESULTS.md)

The frame registers `darken`, `brighten` and `solarize` reload from the corresponding static preset booleans before init and each frame. Assignments keep their numeric values and are visible to subsequent equations. The classic final pass applies the static flags in brighten, darken, solarize, invert order. A programmable composite receives color changes through its authored shader and inputs. [Native register and draw controls](../../verification/classic/animated-darken/RESULTS.md)

The EEL register `invert` loads the numeric value of the static boolean `bInvert` before init and before each frame. Subsequent equations can read signed and fractional writes. The classic final filter uses the static flag after brighten, darken and solarize. Programmable composites have no automatic invert pass. [Native draw controls and replay](../../verification/classic/animated-invert/RESULTS.md)

The per-frame EEL register `gamma` reloads `fGammaAdj` (default 2) before init and on each frame. Frame equations see their raw assignments. After frame code, projectM clamps the register to [0, 8]. The classic display and video echo use the static preset gamma. A custom composite can respond indirectly through a Q register assigned by the equations. [Native clamp and draw controls](../../verification/classic/animated-gamma/RESULTS.md)

The per-frame EEL register `echo_zoom` starts from `fVideoEchoZoom` before init and each frame. Frame equations see their own raw assignments. After those equations projectM clamps the register to [0.001, 1000]. The classic video-echo draw takes its sampling zoom from preset state. Widmo keeps the same ownership and uses its existing static display stage. [Native register trace and video-echo controls](../../verification/classic/echo-zoom/RESULTS.md)

The per-frame register `echo_alpha` reloads the static float alpha and `echo_orient` reloads the static integer orientation. The longer spelling `echo_orientation` is an ordinary EEL variable and persists in the frame context. The classic display takes its blend weights and flips from the static preset settings. The draw takes a signed remainder modulo four and tests the resulting orientation for horizontal and vertical reflection. Negative remainders select neither reflection. [Alpha, orientation and native controls](../../verification/classic/echo-alpha-orientation/RESULTS.md)

### Classic display passes · 7 December 2026

projectM's `VideoEcho` draws the classic display as additive passes into an eight-bit target. Each corner's colour is `gamma × mix × shade`, with the corner shades computed from the time in float32. The plain image is drawn first, then the reflected image. Each is redrawn `trunc(gamma − 0.0001)` more times, the last redraw with the remaining fraction of the gamma. On the reference GPU a pass writes the nearest level, rounding a half up, and the next pass adds its colour to that stored level in float32. Draw the passes in one fragment, rounding after each as the target would. Compute the shades on the CPU in projectM's float steps, and keep Metal from fusing a pass's product into the sum. Rounding each pass on its own with ties to even and summing, as Widmo did, missed ties on the border of _Unchained - Free to Feel (Valium Remix)_ from frame 1. Replaying all 541 importable originals gained one checkpoint and lost none, and byte-identical checkpoints rose from 537 to 721. [Echo probes, fixtures and replay](../../verification/classic/free-to-feel/RESULTS.md)

The WebGPU contract now allows a declared prior-frame read of a retained intermediate. Graph validation requires a writer later in the frame and rejects read/write aliasing. Motion vectors draw on previous history before the warp samples it. A separate RG16F pass records the interpolated mesh coordinates for the following frame. The blur path uses a retained prior-frame sample in warp and the updated texture in composite. Resize and reset clear these dependencies. Repeat filtering uses a retained WebGPU sampler so interpolated samples can cross the texture seam.

The compatibility target is observable behaviour. Each upstream input is identified by its original file hash. Import, browser rendering, five-checkpoint agreement and 120-frame agreement are measured separately. [Reproduction and measured coverage](../../verification/classic/RESULTS.md)

## Named shader textures · updated 3 December 2026

A MilkDrop sampler declaration introduces a name. A read of that name resolves against Widmo’s catalog of bundled assets. The first entry is `sampler_cells`. For an ordinary user image absent from that catalog, the importer specializes sampling to opaque black and its size vector to (1, 1, 1, 1). Linear and nearest filtering with repeat and clamp all yield the same sample for this 1×1 image. Random slots and built-in resources have independent resolution rules. Unsupported reads of those resources produce diagnostics. Unused declarations need no image. A preset cannot supply a URL.

The projectM constructor for a missing image uses an RGB texture. A shader-output fixture verifies the sampled alpha, every size component and all four sampler modes. The native binding probe alone cannot establish the shader-visible alpha. Blur targets have a single mip level. The shader generator samples level zero explicitly so blur reads also work inside pixel-dependent control flow. [Native fixture and replay](../../verification/classic/missing-images/RESULTS.md)

Each translated shader carries its ordered image dependencies into its Effect UI stage. The first image uses the original group 1 contract. Additional images occupy consecutive groups, each with a texture at binding 0 and a sampler at binding 1. Group 0 owns frame data and the shared sampler modes. The host caches pipeline layouts by the ordered 2D and 3D view dimensions for each frame-data layout. It checks the device's bind-group limit before loading additional slots. A device with four groups supports three sampled images in addition to the frame-data group.

The shader translator assigns a slot on first use and reuses it when another sampler reads the same source. Source identity is independent of slot position and filtering. The host shares each upload within the session, prepares all sources before replacing a preset and releases an image when its last stage disappears or the scope closes. Resolving MilkDrop sampler names belongs to the visual package. [Three-image output, resource lifetime and replay](../../verification/classic/multi-images/RESULTS.md)

### Coding and verification decisions in force

- [ADR 0006](0006-audio-in-idiomatic-effect.md) keeps typed-array analysis loops imperative. The native comparison exposed an accumulated warp error from the precision of weak audio bands. The correction rounds at projectM’s single-precision boundaries and keeps the existing buffers. The track-service and platter migrations are separate work.
- [ADR 0007](0007-gpu-packages-rework.md) assigns image ownership to the GPU session and preset semantics to Widmo. Its accepted direction uses newtypes for quantities and optics when updating descriptions. Frame filling stays allocation-free. Parser diagnostics and an Effect-returning session preparation API are recorded migration steps.
- The workspace enforces the recommended Effect and strict Effect UI rules from `@opsydyn/oxlint-effect` through Oxlint. Its current overrides also enforce the bans on conditionals, switches, try/catch and call towers in effect-knobs and the showcase. Oxfmt checks formatting. Moon runs type checking, lint, format, dead-code detection, per-project tests, the GPU browser suite, showcase build and package installation check. The playground GPU task also hashes bundled texture bytes. [Lint configuration](../../oxlint.config.ts) · [Workspace gate](../../package.json)

## Multiple retained shader inputs · 2 December 2026

A stage can declare up to three ordered auxiliary render targets, with the existing single-target form supported. Bindings 4 through 6 follow declaration order and binding 7 supplies a clamp-to-edge linear sampler, independent of the main history sampler. The host validates every dependency, caches bindings per stage and source texture, and invalidates them when the targets change.

Widmo builds two passes per level through the deepest blur requested. Warp samples retained levels before this frame's writers. Composite samples the updated levels after the writers. Each higher level consumes the previous level's filtered output. Only the first level darkens the edges, and only its horizontal pass flips the vertical sampling offset. The three-channel reference fixture encodes a different level in each channel so that an incorrect offset or texture binding is observable. Static blur intervals are resolved at preset import. The horizontal pass expands each nested interval within its parent before texture quantization. Warp and composite GetBlur reads decode that level’s absolute interval. Specializing these constants in the stage shader keeps per-frame data and the host resource contract unchanged. Two gradient fixtures qualify all three levels, including projectM 4.1.3’s collapse of intervals narrower than 0.1. [Native controls and original replays](../../verification/classic/custom-blur-ranges/RESULTS.md)

## Component writes and main-texture samplers

The shader translator resolves single-lane assignments and evaluates a multi-lane right-hand side once before writing its destination lanes. This preserves overlapping assignments such as `ret.gr = ret.rg`. It rejects repeated destination lanes, mixed naming alphabets and out-of-range components.

A single stage can sample the same feedback texture with several filtering and address modes. The GPU session binds shared sampler objects at group 0 bindings 8–11 in linear-clamp, linear-repeat, nearest-clamp and nearest-repeat order. Widmo maps the FC, FW, PC and PW names to these generic bindings. The existing stage-selected sampler remains at binding 1. Sampling modes introduce no new render targets or per-frame allocations. The translator implements a subset of HLSL assignment conversions. WebGPU preparation remains the final type check before a scene replaces the active preset.

## Seeded two-dimensional noise textures

Widmo generates projectM's 256 × 256 straight RGBA8 noise on the first shader read and shares the resulting pixel object between stages. The reference generator seeds itself from the wall clock. For reproducible comparisons, the offline harness selects seed 1 for the 256 × 256 low- and high-quality generators (zoom factors one and eight). Widmo reproduces that macOS reference sequence independently. The dimensions uniform supplies width, height and both reciprocals even when a shader only queries size.

A generic WebGPU stage can supply a trusted pixel object in place of a decoded image URL. The session validates size and byte length, shares the GPU texture by object identity, and releases it when its last stage disappears. Direct upload preserves random alpha and RGB values without canvas premultiplication. The visual package owns the seed, channel packing and MilkDrop sampler names. Both supported noise samplers repeat on both axes, with linear filtering for the default and nearest filtering for PW. High-quality noise uses cubic interpolation across eight-texel lattice intervals, with RGBA8 quantization between axes. Each quality has its own lazily cached pixel object. Warp and composite may select different qualities. [High-quality controls](../../verification/classic/noise-hq/RESULTS.md) · [Low-quality controls](../../verification/classic/noise-lq/RESULTS.md)

## Per-stage frame randomness

Widmo binds the four `rand_frame` components to the shader stage that consumes them. A preset's frame input owns its seeded stream. Reset rewinds it; rendering a logical frame advances it. Warp consumes its draws before composite. The default programmable composite also consumes draws when the preset omits its composite version. Stages that use the uniform read four float32 values from the existing storage buffer. Presets without a read allocate no extra frame storage.

For reference comparisons each preset starts from seed 1. Native projectM normally draws from the process-wide C RNG. On macOS a seeded private `rand_r` stream produces the same sequence without incidental draws from other process code. The comparator isolates the existing shader random calls and records the actual values submitted to each stage. This establishes the deterministic per-preset sequence used by Widmo. It does not establish continuity across arbitrary live projectM preset transitions. [Native trace and browser evidence](../../verification/classic/rand-frame/RESULTS.md)

## Scalar assignments and interpolated shader values

The translator tracks expression width through declarations, calls, grouped arithmetic and swizzles. A scalar destination takes the first component of the evaluated vector result. This applies to an individual channel on the left of a compound assignment. Intrinsics such as `length` and `dot` already return scalars.

For HLSL `lerp`, scalar endpoints are broadcast to the common vector width before WebGPU evaluates `mix`. The factor retains its authored width so a preset can interpolate individual colour channels independently. Conversion occurs during translation; rendering uses the existing passes and resources. [Control fixture and original comparisons](../../verification/classic/shader-conversions/RESULTS.md)

### Two-dimensional texture coordinates

A translated 2D sampler consumes the leading two lanes of a wider coordinate expression. Assignment to a narrower destination takes the leading destination-width lanes after evaluating the right-hand expression. Both conversions use the same component-selection rule. The native control feeds an asymmetric coordinate to a gradient texture and reads the three-component result into a two-component variable. [Measurements and channel-selection control](../../verification/classic/sampler-coordinates/RESULTS.md)

### Warp texture unit zero

The pinned projectM renderer inserts plain `main` into its sampler name set, sorts the names, and binds main texture descriptors before blur and image descriptors. Before the warp mesh draw it binds a linear sampler to unit zero. Its per-frame `wrap` value selects repeat above 0.0001 and clamp otherwise. A qualified main sampler can therefore occupy unit zero while plain main retains its default linear repeat on a later unit.

Widmo resolves that ordering during shader translation. A per-frame wrap assignment reserves one scalar in the existing storage buffer. The warp selects between the existing linear samplers at mip level zero of the single-level history texture. Changing wrap during playback requires no new pipeline or texture. [Native fixture and original measurements](../../verification/classic/warp-unit-zero/RESULTS.md)

The stage-measurement CLI is registered as an explicit Fallow support entry because it runs directly from the reproduction instructions. Fallow continues to check its imports.

## EEL random expressions

Each programmable preset owns a single EEL MT19937 stream shared by its equation blocks. Reset restores the native fresh-process seed, 0x4141f00d. The state array is allocated on first draw. Shader frame randomness continues to use its separate native algorithm. This permits independent sessions and reproducible replay. Native projectM-eval keeps EEL state in process-static storage, so arbitrary multi-preset switching histories can start at a different stream position. The reference runs use one fresh process per preset.

Operand evaluation proceeds left to right, including division and remainder. Conditional expressions consume draws only in the chosen branch. Geometry initialization follows native waveform-then-shape order and includes random-consuming disabled slots. [Native evaluator and GPU qualification](../../verification/classic/eel-rand/RESULTS.md)

### Integer remainder

The remainder operator, and the single `&` that projectM reads as remainder, converts each operand with C's `(int)` cast. The reference is projectM on arm64, where that cast truncates toward zero, clamps to the signed 32-bit range and turns NaN into zero. A dividend such as `sample*983624912364` therefore leaves the same remainder for nearly every sample. A zero divisor still yields zero, and the result is never negative zero. [Native controls and replay](../../verification/classic/astral-remainder/RESULTS.md)

projectM registers `int()` as `floor`, so `int(-1.5)` is −2 rather than the truncated −1. [Native controls and replay](../../verification/classic/int-floor/RESULTS.md)

## Warp raster orientation and mesh precision

On 2 December 2026 we traced a one-level feedback error to warp interpolation. At the three vertices surrounding the first affected texel, both renderers supplied identical horizontal texture coordinates. Their interpolated horizontal coordinates landed on opposite sides of a filter boundary. Native projectM renders the warp with an inverted projection and flips the framebuffer before subsequent consumers read it.

Programmable scenes now declare a full-resolution RGBA8 warp target. The warp draws there in native raster orientation. The next pass loads the corresponding integer texel from the opposite row into current history. Blur and overlays consume that history. The render graph owns the extra texture through resize and session disposal. This costs four bytes per framebuffer pixel and one full-screen pass per frame.

Mesh equations still evaluate in their EEL context. The CPU narrows the resulting transform parameters and intermediate coordinates to float32 at the measured native boundaries. Native transform feedback, fragment readbacks and ordinary playback qualify this decision. Interpolating UVs relative to a triangle corner corrected the first observed byte but introduced a reproducible failure in _mindblob 2.0_. [Warp traceback, alternatives and GPU controls](../../verification/classic/tiling-frame-39/RESULTS.md)

## Composite grid and raster orientation

On 5 December 2026 we traced one- and two-level composite differences in _Ouboros (Metal Finish 2)_ to the same mechanism. projectM draws every composite shader over a 32 by 24 grid. The CPU computes each vertex in float32 with `SquishToCenter` and `powf`, and adds the half-texel offset to the texture coordinate at the vertex. The rasterizer interpolates that coordinate in GL's bottom-up row order. Bilinear filtering quantizes its weights, so a last-bit difference in an interpolated coordinate changes some sampled values. Widmo drew most composites with one full-screen triangle and added the half texel in the fragment shader.

Every composite shader now draws the grid from projectM's float32 vertices. The CPU supplies the float32 half texel, which the vertex shader adds to each texture coordinate. The composite draws to a full-resolution RGBA8 target in native raster orientation, and the final pass copies it to the screen with its rows reversed. This costs four bytes per framebuffer pixel and one full-screen pass per frame. Hue colours and polar coordinates are still computed from Widmo's own grid formula. [Composite trace and controls](../../verification/classic/ouboros-composite/RESULTS.md)

### Composite radius and angle · 7 December 2026

This revises the sentence above that polar coordinates came from Widmo's own grid formula. _martin - lightning [Goody tunnel artifact tweak]_ differed from projectM at frame 1 in its composite shader, which reads `rad` and `ang`. projectM computes both for each composite vertex on the CPU in float32, in `FinalComposite::UvToMathSpace`, with `sqrtf` of a fused sum divided by the aspect diagonal and macOS `atan2f`, and the rasterizer interpolates them. Widmo computed them in the composite vertex shader with the GPU's `length` and `atan2`.

When a composite shader reads `rad` or `ang`, Widmo now stores projectM's float32 values for the 31 × 23 grid points after the warp's, refills them when the size changes, and the vertex shader reads them. Fixed angles on the centre lines stay. A fixture that writes the values' low bits matches projectM byte for byte at all 120 frames; an unfused sum or the nearest float32 angle does not. Replaying the 34 importable originals whose composite shaders read either value gained no checkpoints and lost none. Byte-identical checkpoints rose from 782 to 795. A remaining low-bit difference in _lightning_'s `0.05/(rad2-0.08)`, where `rad2 = length(uv1)`, depends on how each compiler evaluates `length` and is not modelled. [Trace, fixture and replay](../../verification/classic/lightning-composite-polar/RESULTS.md)

### Stored products in varying sums · 8 December 2026

projectM's translation wraps every product in `mult0`, which returns zero when either factor is zero, so a product stays rounded before any sum reads it. Widmo already rounds a product written inside a sum with a varying term, because Metal would fuse the two. _Goody - Vertigo - revisited_ stores the product in a local, `float2 bl = .034*GetPixel(…)`, and samples at `uv-bl`, which Metal fused. The translator now records each top-level local whose last assignment was a varying product and applies the same rounding when a sum with a varying term reads it. A sum with a constant term still fuses, as in both renderers. A fixture matches projectM byte for byte at all 120 frames instead of differing at 106. Replaying the 56 importable originals whose shaders change gained no checkpoints and lost none, and byte-identical checkpoints rose from 805 to 808. [Trace, fixture and replay](../../verification/classic/vertigo-stored-product/RESULTS.md)

### Textured shapes in projectM's rows · 8 December 2026

projectM rasterizes into an OpenGL framebuffer whose first row is the bottom of the image. Widmo's history keeps the top row first, so it drew each shape mirrored. For a textured shape the GPU interpolates the texture coordinate from each pixel's window position, and the mirrored positions gave coordinates a few float32 steps apart. Near a step of the bilinear filter's 1/256 weights that moved a sample, and the shape's feedback grew it. Textured shapes now draw into `target:flipped-rows`, the history with its rows reversed, with y negated, as smoothed and thick waves already did. Each run of such stages costs two exact full-screen copies per frame, and an interleaved shape copies only for the instances whose fill is textured. Untextured fills and outlines still draw in Widmo's rows. _Goody - Vertigo - revisited_ now matches projectM byte for byte at all 120 frames. Replaying the 174 importable originals that draw a textured shape gained 8 checkpoints and lost none, and byte-identical checkpoints rose from 808 to 870. [Trace, fixture and replay](../../verification/classic/vertigo-textured-rows/RESULTS.md)

### Product chains in mult0 order · 8 December 2026

projectM's `mult0` rounds each product of a chain in order, so `(v*texsize.zw)*60` rounds `v*texsize.zw` first. Metal could instead multiply the uniform and the literal together first. _Flexi - infused with the spiral_ offsets its warp coordinates this way, and the reassociated offset differed by a float32 step at some pixels from frame 5. The translator marks an identifier the shader does not declare as a uniform, keeps the mark through a swizzle, and rounds a varying product before a literal or uniform multiplies it again. Products of varying factors, or of constants alone, are left to the compiler. A fixture matches projectM byte for byte at all 120 frames instead of differing at 113. Replaying the 144 importable originals whose shaders change gained 2 checkpoints and lost none, and byte-identical checkpoints rose from 870 to 898. [Trace, fixture and replay](../../verification/classic/spiral-product-chain/RESULTS.md)

### Products fused into texture samples · 8 December 2026

projectM's `mult0` returns zero when either factor is zero. With a numeric literal factor the zero test can go and the product stays rounded before a sum reads it, which Widmo reproduces by observing the product. Without one, measured sums show the compiler fusing a texture sample into the product, `fma(x, y, sample)`, while a sum with an interpolated value such as `uv.y` keeps the product rounded. _Flexi - infused with the spiral_'s warp adds `(…)*200*length(uv_dz-uv)` to `GetPixel(uv_dz).z`. The translator records each product's factors and whether one is a literal or a vector of literals, and emits the `fma` for a product without a literal factor beside a bare sample of the same width. A first version that fused into any term containing a sample raised error at 27 checkpoints of other originals, so the rule stays this narrow. A fixture matches projectM byte for byte at all 120 frames instead of differing at 36. Replaying the 8 importable originals whose shaders change gained 1 checkpoint and lost none. [Trace, fixture and replay](../../verification/classic/spiral-sampled-fusion/RESULTS.md)

### A vector less a widened scalar in a compound sum · 8 December 2026

projectM writes a scalar term of a vector expression as `vec3(…)`. In _martin - mucus cervix_'s `crisp += .05*color - length(zz)*.3`, its compiler adds the whole difference to `crisp`, while Metal added `.05*color` to `crisp` first and then subtracted the scalar. The translator now marks a vector less a scalar that is not a literal, and a compound sum with such a value adds it as a whole, observed through its bits. The same grouping for every compound sum of two terms raised error in three other originals whose terms share a width or start with a literal, and fusing compound sums with sampled products, as `mucus cervix`'s `dx += f1*(noise-.5)` measured, raised it in four. Both stay out. A fixture matches projectM byte for byte at all five checkpoints instead of differing at three. Replaying the 2 importable originals whose shaders change gained 1 checkpoint and lost none. [Trace, fixture and replay](../../verification/classic/mucus-widened-difference/RESULTS.md)

### q variables as uniforms · 8 December 2026

projectM passes q1 to q32 and the shader vectors to its shaders as uniforms. Widmo's translator declared them as shader variables, so the product-chain rule above saw `8+6*q11` in _martin - mucus cervix_'s `float2(h1,h2)*texsize.zw*(8+6*q11)` as varying and left the order of the two multiplications to Metal, whose choice changed with the shader around the line. The translator now treats those that a shader never assigns as uniforms, and an expression of uniforms and literals as a uniform, so the product is rounded in source order as `mult0` implies. Multiplying by `8+6*q11` first matched one frame of _mucus cervix_ exactly but differed in a fixture from frame 11, so that order was not adopted. The fixture matches projectM at every frame except one warp-mesh pixel from frame 74. Replaying the 24 importable originals whose shaders change gained no checkpoints and lost none. [Trace, fixture and replay](../../verification/classic/mucus-uniform-products/RESULTS.md)

### The third lane of a two-product sum · 8 December 2026

projectM's compiler evaluates a three-lane sum as two lanes and one. In _martin - lightning [Goody tunnel artifact tweak]_'s `ret1 = -blur*.1 + crisp*1.1`, its red and green lanes keep both `mult0` products rounded, as Widmo already did, and its blue lane fuses the second product into the first: `fma(crisp, 1.1, -blur*.1)`. Widmo now emits `vec3f((a + b).xy, fma(x, y, a).z)` for a three-lane sum of exactly two rounded products. Applying it to the first two terms of longer sums cost _Geiss - Blur Mix 3_ its byte identity, so longer sums, differences and other widths keep every lane rounded until a measurement says otherwise. A fixture matches projectM byte for byte at all five checkpoints instead of differing at two. Replaying the 35 importable originals whose shaders change gained no checkpoints and lost none, and mean RGB error over the corpus fell from 0.121544 to 0.116442. [Trace, fixture and replay](../../verification/classic/lightning-third-lane/RESULTS.md)

### The darkened centre as a triangle fan · 8 December 2026

projectM darkens the centre with a fan of four triangles, its alpha 3/32 at the centre vertex and 0 at the corners, interpolated by the GPU. Widmo evaluated the same alpha with a formula in the border pass, and in _martin - lightning [Goody tunnel artifact tweak]_ the last bits of that alpha decided which way a blend near a half level rounded. Widmo now draws the fan with its alpha at the vertices, in its own pass between two row flips, on the rows projectM rasterizes, before the borders. Drawn on Widmo's own rows, the fan left a fixture differing along its diagonal edges, mirrored top to bottom. The pass adds two full-screen copies per frame to a preset that darkens the centre. A fixture matches projectM byte for byte at all 120 frames instead of differing at 21. Replaying the 36 importable originals that darken the centre gained no passing checkpoints and lost none; byte-identical checkpoints rose from 898 to 903, and mean RGB error over the corpus fell from 0.116442 to 0.112915. [Trace, fixture and replay](../../verification/classic/lightning-darkened-centre/RESULTS.md)

### A literal added to the next term before a product · 8 December 2026

projectM's compiler does not evaluate `c + x*y + t` in source order when `c` is a numeric literal, the product varies and has no literal factor, and `t` is another varying term. In _cope - the drain to heaven_'s `ruv = 0.5 + (uv-0.5)*s` followed by `ruv.y + pow(rc.x, 0.005)`, it adds `0.5` to the `pow` term first and fuses the product into that sum. Widmo now emits `fma(x, y, c + t)`, with `c + t` rounded, in one expression or through a top-level local whose factors' inputs are not reassigned. Products with a literal factor keep `mult0`'s rounding: including them cost _Flexi - Milkcore_ and its ripple edit their byte identity at frame 120. The rule halves the pixels at which fixtures that isolate the sum differ, but does not remove them, so the exact grouping is still open. Replaying the 6 importable originals whose shaders change gained no passing checkpoints and lost none, and mean RGB error over the corpus fell from 0.112915 to 0.112303. [Trace, fixture and replay](../../verification/classic/drain-literal-product/RESULTS.md)

### The literal's grouping, measured exactly · 8 December 2026

Measuring every input and projectM's result to the last bit replaced the form above. projectM computes `c + x*y + t` as `round(x*y) + round(c + t)`: `mult0` keeps the product rounded, as everywhere else, and the literal joins the next term first. When `t` is a literal, `c + t` is a constant, and the compiler fuses the product with it, `fma(x, y, c + t)`. Widmo now emits both, and lowers `pow(x, 0)` to the literal 1, as the reference compiler folds it. Two obstacles had hidden the form. The composite's `uv` is interpolated, so `rc` is a bilinear blend rather than a multiple of 1/255, and the inputs had to be measured too. Scaling the measurement by q variables kept the compiler from folding the scale into the arithmetic. _cope - the drain to heaven_ now matches byte for byte at all 120 frames. Replaying the 26 importable originals whose shaders change gained 3 passing checkpoints and lost none; byte-identical checkpoints rose from 903 to 907, and mean RGB error over the corpus fell from 0.112303 to 0.107497. [Trace, fixtures and replay](../../verification/classic/drain-literal-grouping/RESULTS.md)

### A product held rounded in a texture coordinate · 8 December 2026

projectM computes _martin - lightning [Goody tunnel artifact tweak]_'s `tex2D(sampler_main, uv-zz*.02)` coordinate as `uv - round(zz*.02)`, the form Widmo already emitted with `roundedTerm`. Exact readouts of every value at frame 14 showed Metal contracting that subtraction through `roundedTerm` at a few hundred pixels per lane. Inside a texture-sample call, Widmo now writes a product added to or subtracted from the coordinate as `fma(x, y, 0)`. It rounds the product as `roundedTerm` intends, and Metal cannot fold it back. Applying the same form to every rounded product changed 222 originals and lost 15 byte-identical checkpoints. So elsewhere `roundedTerm`'s weakness sometimes gives projectM's result, and those sums keep it until they are measured. _lightning_'s history copy now matches byte for byte at all 120 frames. Replaying the 139 importable originals whose shaders change gained 2 passing checkpoints and lost none; byte-identical checkpoints rose from 907 to 908, and mean RGB error over the corpus fell from 0.107497 to 0.103112. [Trace, fixture and replay](../../verification/classic/lightning-coordinate-barrier/RESULTS.md)

## Evaluate inverse warp zoom in the vertex shader

The frame-120 traceback found two warp draws in which the CPU inverse zoom differed from the effective native value by one float32 step. At the first draw the error moved a linear texture sample across its red-channel rounding boundary. Recursive feedback carried that one red level into 41 screen pixels. The second draw accounted for 51 more. An independent Metal calculation recovered the effective native inverse in every one of 120 frames on the reference M4 Pro. [Native measurements](../../verification/classic/tiling-frame-120/NATIVE.md)

The warp and motion-map passes share a vertex shader that evaluates inverse zoom as `exp2(-exponent * log2(zoom))`, applies stretch, warp, rotation and translation, and emits the sampling UV. EEL evaluation remains on the CPU. The scene uploads the native mesh row positions and the aspect, reciprocal aspect and half-texel center narrowed independently to float32. Recomputing those frame and grid values in WGSL cleared frame 120 but introduced nine outliers at the previously clear frame 39.

The scene now uploads 14 floats per mesh vertex in place of two and six additional floats per frame. The increase is 39,624 bytes per scene buffer and per full upload at the fixed 33 × 25 grid. Both passes consume the existing storage binding. The five authored sampling regressions and the original's complete native replay qualify changes to this arithmetic. [Warp evidence and replay](../../verification/classic/tiling-frame-120/RESULTS.md)

## Warp exponent and sines in the vertex shader

On 5 December 2026 we traced the first frame-3 difference in _Ouboros (Metal Finish 2)_ to last-bit differences in the warp mesh coordinates. projectM's warp vertex shader raises the zoom exponent to the power 2r − 1 and evaluates the four warp sines and cosines in float32. Widmo computed both on the CPU in float64. Its radius also skipped the step in which projectM rounds the aspect-scaled coordinates to float32 before `hypotf`. Native controls located each difference. A Metal kernel on the same GPU reproduced projectM's exponent with `fast::pow` but not with `precise::pow`.

The mesh now supplies the zoom exponent and the float32 radius per vertex. The frame supplies warp time, inverse warp scale and the four warp factors. The vertex shader evaluates the power and the sines. It adds each sine and cosine pair in float32 and then applies the warp amount with one fused multiply-add, which reproduces projectM's compiled shader. Adding the four terms one at a time, as projectM's source reads, did not. Each vertex now needs 12 floats instead of 13, and each frame six more. [Controls, fixture and replay](../../verification/classic/ouboros-warp-mesh/RESULTS.md)

## Float32 per-pixel radius and angle

Per-pixel equations receive projectM's float32 mesh radius and angle, widened to double. projectM computes `hypotf` and `atan2f` of the float32 aspect-scaled vertex coordinates when the viewport changes and sets the centre vertex's angle to zero. Until 5 December 2026, Widmo computed both from the exact products in float64. Native controls sensitive to the last bit of either value then differed from projectM at nearly every pixel. Widmo now supplies the nearest float32 radius and angle of the rounded coordinates.

macOS `atan2f` is not correctly rounded. At 640 × 400 it returns the adjacent float32 at 52 of the 825 vertices. Sixteen of them lie on the negative x axis, where it returns the float32 just below the one nearest π. Widmo does not reproduce one platform's maths library. Equations that depend on the last bit of `ang` still differ around those vertices on the macOS reference. [Controls, fixture and replay](../../verification/classic/per-pixel-polar/RESULTS.md)

### macOS atan2f and the warp angle · 7 December 2026

This revises the decision above not to reproduce the platform's `atan2f`. _Goody - Vertigo_ first differed from projectM at frame 3, because its warp shader read `ang`. projectM gives a warp shader each vertex's `atan2f` angle as an interpolated attribute. Widmo computed `atan2` in the shader instead. Diagnostic copies matched projectM byte for byte only with the angles that macOS `atan2f` returns. The nearest float32 angle was not enough.

Widmo now reproduces the reference host's `atan2f` bit for bit. It follows the library's float64 rational approximation, with an exact fused multiply-add, and rounds once. Golden values from the library pin it in unit tests. Widmo stores each warp vertex's angle next to its radius, and the warp shader reads it whenever it uses `ang`. Per-pixel equations receive the same values. Other hosts' libraries may round differently, but the reference is macOS, and every result here is measured against it. Replaying the 120 importable originals that read the angle gained no checkpoints and lost none. Byte-identical checkpoints rose from 723 to 736. [Trace, fixture and replay](../../verification/classic/vertigo-warp-angle/RESULTS.md)

## Sums that end with a literal

On 5 December 2026 the remaining frame-3 difference in _Ouboros (Metal Finish 2)_ led to one sample coordinate. The preset computes `(uv - 0.5) * float2(-1, -1) + 0.5` and then adds a sub-texel offset. projectM rounds the sum with 0.5 before it adds the offset, whether the sum is written inline or stored in a local. Chrome's Metal compiler folded 0.5 into the offset and computed `(1 + offset) - uv` instead. The coordinate's low bits then differed wherever the result is below 0.5.

The translator now observes the float bits of a non-integer sum whose last operation adds or subtracts a numeric literal, when a term with no trailing literal and no literal of its own is added to or subtracted from it. A top-level local assigned such a sum is observed where a later expression or compound assignment adds such a term to it. A first rule that also observed sums before a literal-ending term lost four checkpoints of _ORB - Pastel Primer_, because projectM folds two literals together, as in `(a - 0.5) + (b - 0.5)`.

Both compilers regroup sums depending on the rest of the shader, so no rule local to one expression reproduces projectM everywhere. The rule is kept because the replay gained two checkpoints and lost none, and it costs one byte-identical checkpoint in an original that still matches. [Trace, fixtures and replay](../../verification/classic/ouboros-mirrored-offset/RESULTS.md)

## Cosines scaled by a literal

On 5 December 2026 the one-pixel frame-4 difference in _Ouboros (Metal Finish 2)_ led to its composite term `.3*cos(uv1*2+1.7)`. projectM rounds the cosine and then multiplies it by 0.3. Chrome's Metal compiler folded the literal into its evaluation of the cosine, so the product's last bit differed at about a quarter of the pixels.

The translator now observes the float bits of a `cos` result when a numeric literal multiplies it, on either side. Sines, square roots, varying factors, sums and quotients matched projectM without it, and observing the cosine before a sum or a quotient made those differ, so the rule covers only the measured product. [Trace, fixture and replay](../../verification/classic/ouboros-scaled-cosine/RESULTS.md)

## Products added to varying terms

On 6 December 2026 the frame-8 difference in _Ouboros (Metal Finish 2)_ led to the sample coordinate `uv_echo + grad2*texsize.zw`. projectM rounds the product and then adds it. Chrome's Metal compiler fused the two into one multiply-add, so the coordinate's last bit differed and some bilinear samples moved. Controls showed the same for a product on either side of a sum or a difference, for two products, for scalar and colour products and for compound `+=` and `-=`. projectM fused a product with a constant term, as in `uv*g + 0.25` and the mirrored `(uv - 0.5)*float2(-1,-1) + 0.5`, as Metal does.

The translator now rounds a non-integer product before adding it to, or subtracting it from, another term when both vary, meaning they read a texture or name a shader variable or uniform. It rounds the product on the right of a compound `+=` or `-=` the same way. The product is observed through `modf`, because Metal folded arithmetic through the select barrier in this shader. The older rules for the main texture address and the UV accumulator are special cases of this one and keep their barriers. The replay gained 11 checkpoints and lost none, and four originals now match at all five. [Trace, controls, fixture and replay](../../verification/classic/ouboros-product-sums/RESULTS.md)

### Compound sums with a literal · 7 December 2026

A compound assignment `v += p` adds the product `p` to the variable, so projectM rounds the product first. It does the same in `v += p + c`, where a literal follows the product, although an ordinary `c = p + 0.25` fuses. Round such a product when it is the right side of `+=` or `-=`, then add the literal. Without it, the green update `ret.y += (ret.y - GetBlur3(my_uv).y)*0.1 + 0.03` of _Flexi - mindblob 2.0 [stahlregens glass texture garden mix]_ fused, and its feedback failed at frame 120. Replaying the 26 importable originals whose shaders change gained one checkpoint and lost none. [Trace, fixture and replay](../../verification/classic/mindblob-compound/RESULTS.md)

### Summed products observed through their bits · 7 December 2026

The `modf` observer stops Metal fusing a product into a sum, but Metal may still add the whole part after the product's partner in the sum. That rounds the sum twice. In the noise dither of _Geiss - Explosion 3_, `uv_orig*texsize.xy*texsize_noise_lq.zw + rand_frame.xy`, the coordinate came out one float32 step low at some pixels. Near a bilinear weight's rounding point that moved the noise sample by a level, and the preset failed at frame 120. The bilinear filter, `rand_frame`, `uv_orig` and the product itself all matched projectM.

A product summed with a varying term is now rounded by `roundedTerm`: the `modf` observer, then the select barrier on the recombined value's bits. Neither barrier alone is enough. The select barrier alone failed _Ouboros_'s product sums, as recorded above. Products on the right of a compound `+=` or `-=` keep `modf` alone, because adding the select to them broke the compound-sum fixture of _Flexi - mindblob 2.0_. _Explosion 3_ now matches byte for byte at all 120 frames. Replaying the 214 importable originals whose shaders change gained four checkpoints and lost one, at frame 60 of _martin - lightning [Goody tunnel artifact tweak]_, which differs from frame 1 under both rules. [Trace, fixture and replay](../../verification/classic/explosion-noise-dither/RESULTS.md)

## Scoped shaders and two-dimensional matrices

The translator emits WGSL lexical blocks for standalone scopes and braced if, else-if and else branches with scalar comparisons. Leaving a scope removes its declarations from symbol resolution. Shadow declarations and loop control remain outside this subset. Row-major HLSL float2x2 initializers accept four scalar expressions. Transposing the WGSL column constructor preserves element order. The expression resolver tracks a matrix separately from vector width and preserves operand order in vector–matrix and matrix–vector products. An asymmetric two-sided multiplication fixture qualifies this behavior on hardware. [Batch results](../../verification/classic/shader-scopes/RESULTS.md)

## Immutable sampled volumes

The renderer accepts a sampled RGBA8 volume with a URL and explicit dimensions. A rendering session owns its GPU texture, shares an identical source descriptor across stages and releases the texture on close. MilkDrop supplies two immutable 32³ assets. The pinned projectM verification build fixes the generator seed at one and can read back both uploads in RGBA order. This makes a particular noise realization reproducible across the two engines. The shipping renderer uses WebGPU linear filtering and repeat addressing on all three axes. A stage can combine 2D images and 3D volumes within the device group limit.

MilkDrop shader band variables occupy six additional frame-storage floats when used. Their immediate and attenuated values follow projectM’s shader uniform scaling of 0.01. The expression translator groups compound matrix-product operands before lowering and maps literal vector indices to validated components. [Volume sampling and original replays](../../verification/classic/volume-noise/RESULTS.md)

## Feedback attachment alpha

MilkDrop blended passes opt into the generic stage setting `alphaBlend: "match-color"`. Both color and alpha use the source alpha factor. Ordinary draws weight the destination by one minus source alpha. Additive draws use the full destination. The GPU quantizes the result in the RGBA8 feedback attachment before the next frame samples it. Other graph callers retain source-alpha replacement by default.

The fixed-function warp attenuates RGB by decay and carries sampled alpha into the destination. A custom warp returns its computed RGB with opaque alpha, as in the native shader wrapper. A fixed-warp control retains 64 and 80 levels across consecutive frames.

The two black shapes in the programmable-warp feedback regression write alpha on frame 2. The next warp reads the stored alpha into visible RGB. The native M4 Pro reference produces 191 levels under the ordinary shape and 207 where the additive shape overlaps. [Qualification and corpus replay](../../verification/classic/feedback-alpha/RESULTS.md)

## Animated custom-shape draws

For a shape with per-frame assignments to `sides`, `additive` or `textured`, Widmo evaluates the equations separately for each instance. It restores the shape’s initial T registers, truncates side counts and clamps them to 3–100. It truncates each blend or texture flag before testing for a nonzero value. Native projectM applies those rules in `ShapePerFrameContext::LoadStateVariables` and `CustomShape::Draw`.

The composition declares only the fill and outline variants that the equations can select. For each instance, the fill and its outline precede the next instance. Instances share immutable stage objects. The generic host prepares each distinct stage once and records each occurrence’s index during reconciliation. Its optional vertex range selects a preallocated slice of frame storage and supplies the current draw count. A zero-count overlay can be omitted once history is initialized. Side changes therefore use the existing buffer and mode changes select an already prepared pipeline.

Static shapes keep their packed geometry. Animated sides reserve room for 100 sides per instance within the existing geometry budget. The overlap fixture combines different shape modes in one slot, reads previous-frame alpha in the warp, and measures GPU resource creation across 240 frames. [Native images and corpus replay](../../verification/classic/animated-shapes/RESULTS.md)

## Preset shader inputs and native conversions

Widmo specializes each seeded preset random vector once during shader preparation. Warp and composite consume separate constructor draws. The existing frame-random sequence restarts independently on reset. Shader time drives the four fast and slow roaming sine and cosine vectors. Packed Q-bank lanes share the local shader representation with q1 through q32 when the bank is addressed or written. EEL remains the source of their incoming frame values. A packed four-lane matrix constructor consumes row-major elements. Native output and instrumented GLSL qualify conversions before corpus promotion. [Fixtures and batch evidence](../../verification/classic/shader-inputs/RESULTS.md)

## Composite sampling and folded borders

The first blur allocation can redirect native overlay draws away from history. The completed warp remains available to the composite. Widmo therefore applies the allocation mask to the existing warp sampling path and overlay visibility. Composite reads of plain and qualified main samplers use the current history texture directly. A three-channel control reads the warp through two main samplers and the current blur through a third channel. [Native control and checkpoint measurements](../../verification/classic/one-checkpoint/RESULTS.md)

Border equations can move either radius through zero. In projectM the four rotated triangle fans then overlap. Each covered triangle blends into RGBA8 before the next triangle draws. A signed-distance test loses that multiplicity. Widmo draws the darkened center, the outer border and the inner border in native order in the existing history pass. The vertex shader derives the 48 border vertices from the two evaluated sizes. The GPU applies the existing color and alpha blend factors on every covered fragment. [Overlapping-border fixture](../../verification/fixtures/folded-borders.milk)

## Derivative waveform rasterization

Mode 4 emits derivative-wave vertices for line strips or dots. At 640 × 400 on the reference M4 Pro, projectM changes the covered row between displacements of −0.0020 and −0.0019 framebuffer pixels from an integer boundary. Within half a 1/256-pixel raster step, Widmo moves the vertex to the native side of the boundary after applying the thick-copy offset. A sweep across the boundary qualifies both topologies. A separate fixed-input replay checks the fading waveform at frame 79, where different portions of the same strip cross the boundary. [Native sweep and feedback replay](../../verification/classic/feedback-growth/RESULTS.md)

### Classic lines in the flipped frame · 7 December 2026

projectM draws the waveform into a framebuffer whose rows run from the bottom. A line that passes a pixel column's centre exactly on a row boundary lights the row the rasterizer's tie rule picks in that frame, which is the mirrored row in Widmo's top-down target. At frame 50 of _fed - slowfast 1.1_ one such pixel differed, and the feedback spread it. Neither renderer always took the upper or the lower row, so no tie direction applied in Widmo's frame reproduces projectM. Draw every classic waveform that is a smoothed line strip, thin or thick, as thick custom-wave lines are drawn: copy the image into an intermediate target with its rows reversed, draw the line with y negated and copy it back reversed. Dots and the other classic line kinds are unchanged. _slowfast_ now matches byte for byte at all 120 consecutive frames. Replaying the 242 importable originals that draw such a line gained two checkpoints and lost none, and byte-identical checkpoints rose from 508 to 525. [Trace, fixture and replay](../../verification/classic/slowfast-line-ties/RESULTS.md)

### Double lines in the flipped frame · 7 December 2026

Mode 7, the classic double line, was the one smoothed line strip left on the earlier row rule. That rule moved a vertex within 1/256 of a row boundary down by 1/128 of a row. At frame 4 of _Goody - Vertigo_ and _Goody - Vertigo - revisited_, the thick double line then stepped down a row one column later than in projectM. Draw mode 7 in the flipped frame as well, and remove the row-aligned variant from the geometry stage. The centred spiro keeps its own rule. A port of projectM's float32 line maths left every frame unchanged and was not kept. The [flat double line](../../verification/fixtures/flat-double-line.milk) still lands on projectM's rows. Replaying the 111 importable originals that draw mode 7 as lines gained two checkpoints and lost none, and byte-identical checkpoints rose from 736 to 757. [Trace, fixture and replay](../../verification/classic/vertigo-double-line/RESULTS.md)

### Float32 wave alpha and volume · 7 December 2026

projectM holds the volume as a float: it adds the three band levels as floats and multiplies by `0.333f`. It computes the classic wave's alpha as floats too, rounding after each step: the scale for modes 2, 3 and 5, and the volume fade `alpha * ((vol - start) / (end - start))`, which starts again from the preset's alpha. It casts the colour to floats before dividing by the largest channel. Widmo computed these in float64 and rounded once. At frame 49 of _Geiss - Liquid Beats_ the alpha was four float32 steps from projectM's, three blended pixels came out one level darker, and the preset's warp amplified them until the frame failed. Follow projectM's float steps in the analysis and in the classic wave. The difference shows only where a blend lands on a rounding boundary, so the fixture freezes the one frame of 120 where it did. Replaying all 541 importable originals gained one checkpoint and lost none; _Liquid Beats_ now matches, and no checkpoint's error rose. [Trace, fixture and replay](../../verification/classic/liquid-beats-wave-alpha/RESULTS.md)

### Smooth shape outlines · 7 December 2026

projectM draws a shape's outline as a 1-pixel `GL_LINE_LOOP` with `GL_LINE_SMOOTH`, four times half a pixel apart when it is thick. On the reference GPU a loop covers exactly what its sides drawn as separate lines cover, so the snapped smooth-line coverage below applies to outlines too. The GPU picks each line's major axis from its ends snapped to 1/256 of a pixel, x on a tie, which decides the sides of a hexagon at angle 0 that run at exactly 45 degrees. Draw outlines by the snapped rule, with rows counted from the bottom, and take the major axis from the snapped ends in the coverage and in the quad that carries it, for outlines and motion vectors alike. _martin - girlie affairs_ now matches. Replaying all 541 importable originals gained one checkpoint and lost none, and byte-identical checkpoints rose from 528 to 537. [Native probes, fixture and replay](../../verification/classic/girlie-shape-outlines/RESULTS.md)

### Float32 shape corners · 8 December 2026

projectM computes each custom shape corner and texture coordinate on the CPU in float32, in `CustomShape::Draw`, with a fused multiply-add for each position. Clang folds its `sinf` and `cosf` of one angle into macOS `__sincosf`, which misses the nearest float32 for some angles. Widmo computed corners in float64 and texture coordinates in the vertex shader. As with `atan2f` above, reproduce the reference platform's library: Widmo now computes corners and texture coordinates with a port of `__sincosf` and stores the texture coordinates for the shape stage to read. They match projectM's vertex data bit for bit. _Flexi - infused with the spiral_ still fails from frame 30; its remaining difference lies in rounding ties of the shape pass's interpolation and filtering, which are not modelled. Replaying the 256 importable originals that draw a shape gained no checkpoints and lost none, and byte-identical checkpoints rose from 795 to 805. [Trace, model and replay](../../verification/classic/shape-corner-sincos/RESULTS.md)

### Snapped smooth-line coverage · 7 December 2026

projectM draws motion vectors as 1-pixel `GL_LINES` with `GL_LINE_SMOOTH`. On the reference GPU each line's ends snap to a 1/256-pixel grid on its major axis. Coverage is `1 − |offset| − |shift|`, where the offset is measured on the minor axis from the line through the snapped ends and the shift is the snap interpolated to the pixel, and the major-axis span is half-open from the lower snapped end. Widmo measured the offset from the unsnapped line, which left most motion-vector pixels a fraction of a level brighter; at frame 2 of _martin - girlie affairs_ 497 feedback pixels differed. Compute the ends in projectM's window coordinates through the viewport product and evaluate this rule per pixel; this refines the subpixel motion-vector coverage below. Across 16,110 natively measured line pixels it gives projectM's 8-bit value for 99.2% instead of 80.3%. Replaying the 148 importable originals that draw motion vectors gained and lost no checkpoints, and byte-identical checkpoints rose from 525 to 528. [Native probe, fixture and replay](../../verification/classic/girlie-motion-snap/RESULTS.md)

The rule's limit shows at high motion-vector alpha. On the reference GPU coverage comes in steps of 2⁻¹⁵ and differs from the rule by about one step, which a constant minor-axis shift or rounding does not remove. At alpha 1 that residue stays within a level. At alpha 894, as one frame of _ORB - Quicksand_ draws, every pixel with coverage above about 0.0011 takes the full colour, and the residue moves isolated pixels by a whole colour. Treat that as a precision limit, not a reason to change the rule, unless the GPU's fixed-point smoothing is reproduced exactly. [Quicksand trace](../../verification/classic/quicksand-line-tails/RESULTS.md)

## Waveform dot cells

projectM draws classic and custom-wave dots as one-pixel `GL_POINTS`. On the reference M4 Pro each dot snaps to 1/256 pixel. A dot that then lies on a column boundary covers the column to its left, and one on a row boundary covers the row below it in the image. WebGPU on the same machine covered the row above. Widmo moves classic and custom-wave dots to the native cell in the vertex shader. Custom-wave dots once skipped that step, so some drew one row higher than projectM. [Custom-wave dot cells](../../verification/classic/ouboros-dots/RESULTS.md)

### Ties · 5 December 2026

Frame 7 of _Ouboros (Metal Finish 2)_ led to a custom-wave dot exactly half a 1/256-pixel step past a column boundary. projectM rounded the tie up; Widmo rounded it to even. Dumps of projectM's dot positions and a sweep of 54,324 dots placed on and around ties fixed the rule. The column comes from x scaled by half the width and then biased, each step rounded to float32, with a tie rounded up; a barrier keeps Metal from fusing the steps. The row comes from one rounding of y scaled and biased from the top, with a tie rounded down. The row rule predicts every sweep dot. Within one float32 ulp of a tie, projectM's column depends on screen position in a way no viewport formula tried reproduces, and the column rule misses 336 sweep dots there. Widmo accepts that limit rather than model one GPU's rasterizer further.

Custom waves drawn as dots or thin lines now smooth their points in projectM's `SmoothWave` order, as thick lines already did; it reproduced every dumped midpoint. Replaying the 196 affected importable originals gained no checkpoints and lost none. [Dot-tie trace, sweep and replay](../../verification/classic/ouboros-dot-ties/RESULTS.md)

### Classic circle arithmetic · 6 December 2026

Frame 48 of _Ouboros (Metal Finish 2)_ led to a classic waveform dot two rows from projectM's. Widmo computed the circle's vertices in float64 and rounded once, and smoothed classic waves in a symmetric form. A dump of projectM's waveform inputs and outputs, read against its disassembly, showed each float32 rounding and each fused multiply-add. The waveform filter, centre, aspect, time and mystery parameter are now float32 for every classic mode, the circle follows projectM's compiled steps, and every classic wave smooths in the `SmoothWave` order. `fma32` gives the fused result exactly from float64 arithmetic. Positions now equal projectM's except at the 17 of 28,800 vertices where macOS's sine or cosine is not the correctly rounded one; Widmo does not reproduce a platform's math library.

With exact positions, two dots showed that the row rule has the limit the column rule has. Within about 0.005 of a 1/256-pixel step past a row tie, projectM's row depends on screen position, and none of 64 viewport formulas or eleven fixed thresholds reproduced both the earlier sweep and the new fixture. The rule stays, and one such dot now differs at frames 12 to 15 of _Ouboros_. Replaying the 530 importable originals that draw a classic waveform gained no checkpoints and lost none, and byte-identical checkpoints rose from 487 to 492. [Trace, fixture, row cases and replay](../../verification/classic/ouboros-classic-circle/RESULTS.md)

### Viewport product · 7 December 2026

Frame 12 of _Ouboros (Metal Finish 2)_ was the row case above. A sweep of 425,314 dots just past row ties at 393 boundaries showed that projectM's row depends on the float32 y alone, and on how the GPU's viewport transform multiplies. Its multiplier adds half an ulp of the binade the product has before normalisation and then truncates. A product of two mantissas that stays below 2 rounds a tie away from zero; one that carries rounds up only from three quarters of an ulp. The window coordinate is that product plus half the viewport, rounded to float32, counted from the left and from the bottom, and a 1/256-pixel tie rounds up.

Dot cells now use this rule on both axes. It replaces the separate column and row rules and removes both limits recorded above: it reproduces the row sweep, the earlier sweep's 336 missed columns and a new fixture of 434,400 dots at row and column ties. The shader computes the product from the operands' bits in integer arithmetic, so Metal cannot fuse or reorder it. The rule describes the Apple GPU that renders the reference; Widmo places a dot at its cell's centre, so its own output does not depend on the GPU it runs on. Lines keep their own tie rules. _Ouboros_ now matches projectM byte for byte at all 120 consecutive frames. Replaying the 196 importable originals of the dot cohort gained no checkpoints and lost none, with no error rising. [Trace, sweep, fixture and replay](../../verification/classic/ouboros-viewport-product/RESULTS.md)

The frame-series Playwright probe and the two earlier single-checkpoint probe templates import helpers relative to their execution location in the playground. Fallow excludes those saved templates using the existing verification convention. The playground regression tests run through the normal project checks.

## Per-pixel equation state

The per-frame and per-pixel EEL evaluators each own their user variables. On each tick, load clock, audio and viewport inputs into both contexts before running frame equations. Then copy q1–q32 from the frame evaluator into the pixel evaluator once. Reload the ten geometric transforms before each vertex. Pixel-local writes survive subsequent vertices and frames until reset. This follows projectM 4.1.3 in `MilkdropPreset::PerFrameUpdate` and `PerPixelMesh::CalculateMesh`. The indefinite playback clock supplies zero for pixel `progress`. [Native fixture and controlled warp comparisons](../../verification/classic/warp-inputs/RESULTS.md)

Viewport aspect registers differ by evaluator. The pixel evaluator receives projectM’s single-precision aspect on each axis (at most one). The frame evaluator receives its single-precision reciprocal. Copying a frame aspect to a Q register exposes that frame value to pixel equations alongside their own direct aspect. [Native mesh and replay evidence](../../verification/classic/warp-aspect/RESULTS.md)

### Float32 preset values · 7 December 2026

projectM reads every numeric preset field with `std::stof` into a float, and its defaults are float literals. It widens each into the EEL double before the per-frame equations run; custom shapes and waves hold their fields the same way. Widmo held the decimal values as doubles. A field that an equation computes with could then round to a neighbouring float32: at frame 4 of _fed - slowfast 1.1_, `zoom+0.15` from `zoom=1.3345` gave a mesh zoom one float32 step from projectM's, and the warped coordinate moved by a step across bands of the image. The parser now rounds each field to float32, and the defaults that are not exact in binary are rounded too. Replaying all 541 importable originals gained one checkpoint and lost none; _slowfast_ now matches, and byte-identical checkpoints rose from 493 to 508. [Trace, fixture and replay](../../verification/classic/slowfast-float-values/RESULTS.md)

## Shared analysis window for MilkDrop audio inputs

Use the 480 single-precision window coefficients measured from the pinned projectM analyzer. Both stereo channels use the same read-only data for synthetic and live PCM. The reference implementation constructs this fixed window with native single-precision sine. Evaluating the expression in JavaScript changed two coefficients on the reference system. Weak-band normalization and presets that raise band values to high powers amplified those differences. Store the complete window once in the audio package. The EEL evaluator and GPU host continue to consume their existing inputs. [Coefficient comparison, Q-register traces and hardware replay](../../verification/classic/rotation-q/RESULTS.md)

## Counted shader loops and single ampersand

Accept a top-level shader while loop when the importer can prove its scalar counter and inclusive upper bound from literal assignments and the body ends with an unconditional unit increment. The current subset permits at most 32 iterations per loop. The importer invalidates known values on writes and redeclarations and rejects nested blocks and changes to either loop control inside the body. The translated loop leaves the counter at its native post-loop value. Scalar integer locals use WGSL i32. Mixed arithmetic promotes an integer operand to float, while division of integer operands stays integral. Scalar and vector comparison masks produce numeric zeros and ones. These operations remain in the shader translator.

In EEL, single ampersand follows the executable semantics of the pinned projectM 4.1.3 scanner. It emits the remainder token for this character, so the existing remainder evaluator supplies signed integer conversion, precedence and zero-divisor handling for both spellings. The native fixture distinguishes this from bitwise and boolean operations. [Native controls and corpus replay](../../verification/classic/loops-and/RESULTS.md)

### Grouped scalars in shader multiplication

For a vector multiplied by a parenthesized scalar expression list, lower the first scalar and parse each remaining scalar before accepting the group. In five original warp shaders projectM emits a single broadcast of Q3. Unequal literal and coordinate controls confirm which operand reaches the GPU. This decision is scoped to the right-hand operand of vector multiplication. Standalone declarations can generate different GLSL for the same punctuation. [Native controls and corpus replay](../../verification/classic/shader-parentheses/RESULTS.md)

### Medium-quality 2D noise

MQ uses the existing scoped 2D image binding and cached seeded pixel generator. The 256 × 256 RGBA8 texture uses a four-texel interpolation lattice. Both linear-repeat and point-repeat reads share the image. Its dimensions are available without allocating a texture. The native comparison pins the same seed as the other full-size noise textures. [Texture readback and sampling controls](../../verification/classic/noise-mq/RESULTS.md)

### Subpixel motion-vector coverage

Supply the two motion-vector endpoints in screen pixels as a flat vertex output. The fragment shader measures the signed minor-axis distance from each pixel center to the segment. Keep the existing major-axis extrusion, texture sampling and blend factors. The measured edge response and the full affected replay support this precision change. A constant fitted to one line failed independent length controls. [Native measurements and scope](../../verification/classic/noise-mq/motion-edge-sweep/RESULTS.md)

### Motion-vector counts · 7 December 2026

projectM takes the whole parts of `mv_x` and `mv_y`, and only when a whole part passes 64 or 48 does it cap the count and drop the fraction. Between the cap and the next whole number the fraction still spreads the rows, so 48.48 draws 48 rows over 48.48 cells. Widmo capped the values themselves, and moved every vector of _Free to Feel_ at the three frames where its `mv_y` lay between 48 and 49. Cap the counts as projectM does. [Trace and fixture](../../verification/classic/free-to-feel/RESULTS.md)

### Warp rotation and translation precision

Store the evaluated rotation angle in the vertex buffer. Evaluate sine and cosine in the GPU vertex shader, round the translation plus one half, then subtract it from the rotation center. Accumulate the cosine and signed sine contributions in that order before applying inverse aspect and the half-texel bias. The linked native draw and its texture samples determine the rounding boundaries. [Fractopia controls and corpus replay](../../verification/classic/fractopia-warp/RESULTS.md)

### Literal less two sampled terms

projectM computes the scalar compound sum `v += c - s - t` as `(v + c) - (s + t)` when `c` is a numeric literal and both `s` and `t` read textures. Emit that grouping and observe both parenthesized results with `roundedScalar`, because Metal otherwise keeps the source order. Leave one subtraction, interpolated operands, vector destinations and plain assignment in source order. Native captures with interpolated coordinates grouped those operands differently. [Fractopia frame-4 trace and corpus replay](../../verification/classic/fractopia-frame4/RESULTS.md)
