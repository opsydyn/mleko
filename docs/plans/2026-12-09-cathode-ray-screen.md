# A cathode-ray screen

Status: built, 2026-12-09, as asked ("Yes, build") after phase 3 of the Rack view.

## Summary

A screen can be switched to look like an old television: the picture drawn as a tube
shows it, behind curved glass in a deep cabinet. It gives the Milks' pictures a strong
retro feel without changing what they draw.

## Parts

1. **The picture**, `openCathodeRay` in `@widmo/webgpu`: one last pass over whatever
   reaches a screen, at the screen's own size. Barrel distortion with black rounded
   corners, a slight misconvergence of red and blue, bloom, scanlines that bright colours
   bleed through, an aperture-grille phosphor mask, a vignette, a faint flicker and a slow
   roll bar, and a warm-up when it comes on: a bright line that opens into the picture.
   Under reduced motion there is no flicker, roll or warm-up.
2. **The housing**, a third `Bezel` kind, `Cathode`, in `@opsydyn/effect-knobs`: a deep
   cabinet, a speaker grille under the screen, and a sheen on curved glass. It is the same
   element as the other kinds, so a screen's contents are never rebuilt when it changes.
   In forced colours it is a plain bezel.
3. **Where it shows**: a `TV` selector on the Outputs module, Off, Main, Monitors or All,
   kept with the rack. In forced colours the plain picture shows, whatever it is set to.

## Done means

- A screen set to TV shows black corners, scanlines and the mask; the others are as they
  were; a fresh rack is as it was.
- Reduced motion: a still tube, the same frame to frame for a still picture.
- Forced colours: the plain picture and a plain bezel.
- The setting comes back after a reload, and a kept rack without it opens with TV off.
- Pictures in each look and at both widths; every check passes.

## Done

Built 2026-12-09.

- The tube pass is `packages/webgpu/src/cathode-ray.ts`; the Rack program draws a screen
  through it when that screen is a television (`setTube`). GPU tests: a television bends,
  lines and masks Main and leaves the monitors as they were; under reduced motion it comes
  on at once and two frames of a still picture are the same to the byte.
- The housing is the `Cathode` kind of the library's `Bezel`, tested in its panel-bits
  tests and shown in the showcase's bezel row with the others.
- The `TV` selector is on the Outputs module, wider than the Blend so its two middle names
  sit apart. A session test switches Main to a television and back, keeps it across a
  reload, and shows the plain picture while colours are forced; a mutant without the
  forced-colours guard fails it. A rack kept before there were televisions opens with TV
  off, and nothing said.
- Pictures: `verification/rack-view/screens/tv/`, every screen a television, then Disco,
  in each look and at both widths.
