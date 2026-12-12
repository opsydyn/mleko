# Inferno: the smooth line's interpolation along its length

_ORB - Inferno_ and _ORB - Quicksand_ still fail. After the [snapped quad](../inferno-line-quad/RESULTS.md), Widmo lights every motion-vector pixel projectM lights at Inferno's frame 79. Across the line's width, Widmo's coverage already matched projectM's exactly. Along the line, projectM's coverage falls short by whole multiples of 2⁻¹⁷, which Widmo's rule does not reproduce pixel for pixel. At an alpha of 894 each such step is about two levels of red. This round swept single lines to find that term. It found what limits it, but no rule. No production code changes, and the ledger is unchanged. [Measurements](measurements.json)

## The position along the line

On a horizontal line whose height lies exactly on the pixel grid, projectM's coverage is `1 − |p − X| − |minor offset|`. Here `p` is the pixel centre and `X` a position along the line held in float32, whose step is 2⁻¹⁷ between x = 64 and 128. Interpolating the line's window ends exactly at the snapped weight `(p − sa)/(sb − sa)`, then rounding toward zero to float32, reproduced projectM's coverage at 7,632 of 11,388 pixels on short swept lines. On Inferno's frame-79 segments it reproduced 34,766 of 93,874. No float32 form of that interpolation tried did better than 7,722 of 11,388.

## The hardware's own weight

A second probe draws the same lines with a fragment shader that writes a varying: 0 at the first vertex and 1 at the second. That gives the weight the GPU itself interpolates over the driver's smooth-line quad. The coverage it reports is identical to the first probe's. [Probe source](varyings.mm)

Across 400 long horizontal lines and 46,773 pixels:

- At each column, every row of a line carries the same weight: 0 of 23,988 columns differ. The weight depends on x alone, not on which of the quad's two triangles holds the pixel.
- The weight with perspective equals the weight without it at every pixel.
- It equals the correctly rounded float32 of the exact snapped weight at only 21,200 pixels. It lies within 2×2⁻²⁴ of it everywhere, mostly below it.
- One float32 plane `fma(A, x, C)`, with any coefficients, reproduces it along only 6 of 80 lines. With the product rounded first, at least 75 of 80 fail at every origin tried, including 8-, 16- and 32-pixel tiles. Two planes split anywhere along the row fit 11 of 60, and a scaled distance `(p − sa)·R` with any `R` fits 7 of 400.
- A Metal compute kernel on the same GPU evaluated the candidate formulas with fast math on and off, including a projection of the pixel onto the line. None matched more often than the exact snapped weight. [Kernel source](weights.mm)

Coverage computed from the hardware's own weight, as `fma(t, b − a, a)`, matched 28,257 of 46,773 pixels. The driver's position along the line is therefore not this varying's interpolation either.

![The hardware weight minus the exact snapped weight along four long lines](weight-error.png)

_The weight the GPU interpolates along each of four long horizontal lines, minus the exact snapped weight, by pixel column from x = 60 to 132. Each band is one line, with its centre line at zero and ±2×2⁻²⁴ at its edges. The error drifts linearly within a stretch and jumps by about one 2⁻²⁴ step between stretches._

## What remains

Reproducing projectM's coverage at an alpha of 894 needs the arithmetic Apple's OpenGL driver and GPU use to interpolate along a smooth line. On the GPU itself, plane, barycentric, tile-relative and projection forms all fail. The next step would be the driver's own line shader, which this round did not obtain. Without it, _ORB - Inferno_ and _ORB - Quicksand_ remain the two originals that diverge.

## Next difference

_martin - gentle happiness_'s composite was traced next. Its rotated samples differ, and projectM's compiler moves the aspect factor onto the rotation's sine and cosine, but that grouping removed only 2% of its differing pixels. [The composite's rotated samples](../gentle-composite/RESULTS.md)

A later round found what the GPU interpolates. It is the line's own window position, over the triangle on the line's first end, and drawing that triangle reproduces it. [The position a smooth line interpolates](../inferno-line-plane/RESULTS.md)

## Reproduce the measurements

```sh
clang++ -std=c++17 -framework OpenGL -framework AppKit varyings.mm -o varyings
clang++ -std=c++17 -fobjc-arc -framework Metal -framework Foundation weights.mm -o weights
```

`varyings` reads lines as clip coordinates `x1 y1 x2 y2` on standard input. For every lit pixel it prints `index x y coverage weight weight-without-perspective clip-x`, rows counted from the bottom. `weights` reads `px py ax ay bx by` per line and prints eight candidate weights. With any argument, it compiles with fast math off.
