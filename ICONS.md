# Icons

The rules the library's icons are drawn by. A new icon is drawn from this file and from two or three of its neighbours, rendered side by side.

## Origin

The style is Etch, chosen on 1 December 2026 over an outline style and a carved one, after all three were drawn on a copy of the transport panel. The brief was "a bit rock and roll but classy, audiophile". The controls these icons sit on are drawn as machined metal, so each icon is one piece cut from the same sheet; the single round-ended cut is the stencil on a flight case.

The method follows the `draw-icons` agent skill (ronykax/skills, Apache-2.0), read and not installed. No path was taken from an icon library.

## Rules

All values are in units of the canvas.

- **Canvas.** `viewBox="0 0 24 24"`. The live area is 2 to 22. A point may reach 1.5 or 22.5 where a shape would otherwise look small beside its neighbours: the tip of a plug, an arrowhead. Nothing goes outside 1 to 23, and a test holds that.
- **View.** Straight on.
- **Construction.** One filled path per icon, in `currentColor`, with the default non-zero fill. No strokes, masks, clips or gradients. An icon is one connected piece. Where the object is two things, they are joined: the two bars of pause share a foot.
- **Corners.** Outer corners are sharp. Curves are used only where the object is round: a disc, a headband, a filter's slope.
- **Cuts.** Every detail inside the silhouette is a cut 1.5 wide with a half-round end of radius 0.75. A cut runs in from an edge. It never closes a loop and never cuts the piece in two. A ring is therefore an open C, as in loop.
- **Signature.** Most icons carry exactly one cut. An icon whose silhouette is already detailed, such as waveform, carries none. An icon whose object is several of something carries one cut between each: preset's two lines, meter's three gaps, pad's four.
- **Weight.** No part of the piece is thinner than 2 across, including the bridge left where a cut stops short of an edge, and no gap between two parts of it is narrower than a cut.
- **Tones.** One. A lit icon is the same path in an accent colour, with the glow added by its surroundings.

## Sizes

- **16 px** beside a legend, in the legend's ink. This is the size gaps are tested at: a 1.5 cut is one device pixel there.
- **About 24 px** engraved on a push button's face (44% of the button's width), in the face's dark ink.
- **20 px** lit on a display.

One drawing serves all three. Nothing is shown large enough yet to need its own.

## Decisions

- **Cue is a flag, not a marker on a line.** The first drawing, a triangle pointing down onto a baseline, read as "download".
- **Pause is joined at the foot.** Two separate bars would break the one-piece rule. The join is at the bottom, where a stamped part would keep its bridge.
- **Record has a cut.** A plain disc would be the same shape as jog at 16 px without one; record's cut runs in from the right and jog's from the top.
- **Low-pass and high-pass are the area under the curve**, not the curve as a line, because the style has no lines.
- **Disco is a mirror ball, and breaks the one-piece rule.** A dancer was drawn first: at 16 px it read as a person with an arm up, not as disco. A ball with cuts read as a striped bauble, because cuts cannot cross and so cannot make a grid. So this one icon is separate tiles, with gaps of 1.4, a stem and a single glint. It is the only exception; a new icon does not take it as licence.
- **The Player is a screen and the DJ desk a turntable.** The screen stands for the picture the Player shows; the turntable is a record under its tonearm. Without its cut, the turntable read as a bomb and its fuse.
- **The Rack view is three modules hanging from a rail.** It is several of something, so it carries a cut between each module, as meter does. The rail is wider than the modules by 2 each side, so the ears keep the weight rule.
- **The demo button wears play and stop, not a picture of its own.** Tape reels were drawn first, for a demo tape. In the header, two discs side by side were too slight to read. A cassette needs its reels, which cuts cannot draw; with cuts down from the top for reels it read as a crown.
- **There is no settings or sync icon yet.** A gear and a pair of opposed arrows both need more than one cut to read, and were left until something needs them.

## Neighbours

Render a new icon beside `play`, `kill` and `preset`: a pointed shape, a round-ish one and a detailed one.

## Where they live

`packages/effect-knobs/src/icons.ts` holds each icon's path, and `Icon(h, name)` draws one. `PushButton` takes an `icon`. The showcase's Icons page shows the whole set large, at 16 px, and in place.
