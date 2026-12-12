# Plan: a Rack view for the player

Status: proposed, 2026-12-08. Nothing is built. Decisions agreed the same day are marked.

## Summary

| Question           | Recommendation                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| What it is         | An audio player with MilkDrop mixing: a third view beside Player and DJ, the same running session, drawn as a patchable rack under three screens |
| Core experience    | Unchanged: one track plays (agreed). Drop an MP3 on the Track module, or press Demo, and it plays as in Player                               |
| Screens            | One large Main screen and two small monitors. Main is what fullscreen and Disco show. All three are patchable (agreed)                       |
| Mixing             | By patching: Milk modules make pictures, a Mix module blends two, and cables decide what reaches which screen                               |
| Presets            | Three Milk modules in phase 1 (agreed), behind a measurement gate, as ADR 0008 measured only two                                            |
| Default patch      | Normalled, so a new session works with no cables touched                                                                                    |
| Cable swap on Main | Dissolves over 450 ms from a snapshot of the outgoing picture (agreed); monitors cut                                                         |
| Render budget      | Only what reaches a screen runs, each preset once however many screens show it                                                             |
| Detail             | Every small part is a library component, a "bit": screws, rails, lamps, plugs and the rest (agreed). Classified below, built before the view |
| Switcher           | A Rack button beside Player and DJ, top right                                                                                               |

## The view

```
┌──────────────────────────────────────────────────────────┬───────────────┐
│                                                          │   Monitor 1   │
│                        Main                              ├───────────────┤
│                                                          │   Monitor 2   │
└──────────────────────────────────────────────────────────┴───────────────┘
 ┌─ rail ────────────────────────────────────────────────────────────────────┐
 │ TRACK        │ MILK A  │ MILK B  │ MILK C  │ MIX          │ OUTPUTS      │
 │ sleeve, name │ preset  │ preset  │ preset  │ fader A──B   │ ○ Main       │
 │ ⏮ ⏯ ⏭ scrub │ ○ audio │ ○ audio │ ○ audio │ ○ A  ○ B     │ ○ Mon 1      │
 │ level meter  │ ● pic   │ ● pic   │ ● pic   │ ○ fade CV    │ ○ Mon 2      │
 │ ● audio out  │         │         │         │ ● pic out    │              │
 └─ rail ────────────────────────────────────────────────────────────────────┘
   ○ input   ● output
```

Main takes about three quarters of the width, and the monitors stack beside it. On a
narrow window they drop below it in a row. The rack sits beneath, built from
`SynthPanel`, `Rack`, `Port`, `Cables` and `PatchList`, as the showcase story is. Every
control and every bit is a library part.

The Track module carries the player's whole job, so the view still reads first as a
player: the Track module is placed first, and it is the widest.

## Modules

- **Track.** The player's sleeve, transport, scrub, level and meter, as in Player view.
  Drop an MP3 on it, or use its load button. Output: audio.
- **Milk A, B and C.** One MilkDrop preset each. Drop a `.milk` on it, or pick a built-in
  one. Each module shows its preset's name, and a lamp shows whether it is running.
  Input: audio. Output: picture.
- **Mix.** Blends two pictures with a fader, as the DJ crossfader blends images, but with
  no audio. Inputs: picture A, picture B, and a control input for the fader (phase 2).
  Output: picture.
- **Outputs.** The three screens' inputs: Main, Monitor 1 and Monitor 2.
- **Line in** (the existing analysis-only input). Output: audio, so a Milk can follow the
  room instead of the track.

Phase 2 adds a **Beat** module: the track's analysed tempo as a control output. A cable
into Mix's fade input then swings the blend on the beat. That is where mixing by plugging
goes further than a crossfader.

## Signals

Three kinds, each with its own cable colour and port lamp:

| Kind    | From → to                 | Notes                                                     |
| ------- | ------------------------- | --------------------------------------------------------- |
| Audio   | Track, Line in → Milk     | PCM at audible time, as each DJ deck's preset reads today |
| Picture | Milk, Mix → Mix, Outputs  | A texture on the one GPU device; no copies between modules |
| Control | Beat → Mix fade (phase 2) | A number per frame                                        |

An input takes one cable. An output may feed many, so one Milk can be on a monitor and in
the Mix at once; it still renders once.

**Normalling.** As on hardware, a socket with no cable takes a default:

- Every Milk's audio input defaults to the Track.
- The Mix's inputs default to Milk A and Milk B.
- Main defaults to the Mix, Monitor 1 to Milk A, and Monitor 2 to Milk C.

So a fresh session shows A and B mixed on Main, A on one monitor and C, ready to bring in,
on the other. Plugging a cable replaces only that one default. As on hardware, the panel
marks a normalled socket with a short printed line to the socket it defaults to. The
patch list names defaults as defaults, not as cables.

## Rendering

The picture graph is pulled from the screens. Each frame, the renderer walks back from the
three screen inputs and steps only the Milk modules it reaches, each once. A Milk that
reaches no screen sleeps, and its lamp goes out. When it wakes, its feedback history
starts again, as a freshly loaded preset's does.

Monitors present at their own size from the same textures. They add a blit each, not a
simulation. Swapping what feeds Main dissolves over 450 ms. Monitors cut, as monitors do.
Under reduced motion, Main cuts too.

**The three-preset gate.** ADR 0008 measured two running presets at 1080p. Before the
third Milk ships, the same long-run frame-interval and audio-drift measurements are run
with three demanding presets all reaching a screen. Stop and ask if three cannot hold the
DJ mode numbers. The fallback is to keep three modules but let only two run at once.

## Bits: the small parts, as components

Agreed 2026-12-08: the detail is the point, so every small part is a library component,
drawn once and used everywhere it appears. A bit:

- does nothing when touched, and is hidden from assistive technology unless it says
  something, as a lit lamp with a label does;
- draws the same every time: any variation, such as a screw's angle, is seeded from the
  caller's id;
- has its forced-colours and reduced-motion behaviour, and its own tests;
- appears in a showcase "Bits" story, with every kind side by side.

Bits sit between the controls, which do something, and the mods, which dress a whole
cabinet by slot (`mods.ts`). A mod may be built from bits: the cabinet's "Screws"
hardware becomes four `Screw` bits.

### Found in the library today

| Bit        | What it is                                          | Drawn today in                                      | Kinds and states                               |
| ---------- | --------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| Screw      | A fixing at a panel's or cabinet's corner           | `synth-panel.ts`, and again in `mods.ts` hardware   | Cross pan head, slotted, hex; seeded turn      |
| Rail       | The rack's aluminium rail and its mounting slot     | `rack.ts` row background                            | Top, bottom                                    |
| Blank      | A plain panel filling a row's gap                   | `rack.ts`, as a `SynthPanel` with no title          | Any width in units                             |
| Grip       | The finger grip a module is picked up by            | `rack.ts` move key                                  | Rest, focused                                  |
| Lamp       | A lens with a light behind it                       | `led.ts`, `port.ts`, `meter.ts` segments, `mods.ts` pilot | Round, segment, jewelled; colour; lit level |
| Socket     | A jack's washer, hex nut, bushing and bore, face-on | `port.ts`; `jack.ts` side-on shares `sockets.ts`    | Held, accepts                                  |
| Plug       | A cable's plug seen end-on                          | `port.ts` seated, and again in `cables.ts` held     | Colour, seated, in hand                        |
| Legend     | Printed panel lettering                             | `surface.ts` `Legend`                               | Already a component                            |
| Scribe     | A printed line on a panel                           | `surface.ts` flush section edge                     | Divider; normalling line (new)                 |
| Bezel      | The frame and glass round a display                 | `surface.ts` `recess` and `Inset`                   | Already a style; needs a component             |
| Badge      | A nameplate                                         | `mods.ts`                                           | Already a component                            |

A knob's knurl, skirt, cap and pointer stay internal to `Knob`: they are one control's
parts, not shared bits.

### New bits the Rack view needs

- **Screen bezel and plate.** The frame round each of the three screens, with a small
  printed plate naming it: Main, Monitor 1, Monitor 2.
- **No-signal card.** What a screen shows with nothing reaching it: its name and "No
  picture", not plain black.
- **Normalling line.** The short printed line from a socket to its default.
- **Running lamp.** A Milk's lamp: lit while it runs, out while it sleeps.
- **Drop well.** The marking a module shows while a file is dragged over it.

## Details to catch

The small things that decide whether this feels like hardware or a toy:

- Cable colours follow the signal kind, so a picture cable is never mistaken for audio.
- While a cable is held, only sockets of its kind light. A wrong socket does not light,
  and dropping a cable on one says why.
- A Milk dropped onto a module shows its preset's name on that module at once, and its
  picture within a frame of loading.
- A preset file that fails to load leaves the module's previous preset running, and says
  so on the module, as DJ mode does.
- Moving a module carries its cables, as the Rack story does.
- The Track module's meter and the screens follow the same audible clock, so a beat shows
  on all three screens at once.
- Fullscreen and Disco take Main only, at full resolution.
- The patch list, the keyboard path and the drop targets all work without a pointer. A
  file can always be chosen with a button as well as by dropping it.
- Forced colours, reduced motion and both colour schemes, for every module and every bit.

## Library changes, made first

Every desk control comes from `@opsydyn/effect-knobs`, so these come first:

1. The bits above, each extracted from where it is drawn now. Where a part is drawn twice,
   both places move to the one bit, with no visible change, and tests prove that.
2. `Port` gains a signal kind that includes `Picture`. The held cable only lights inputs
   of its own kind (`data-accepts`). The caller still owns the patch; the library only
   stops offering a wrong socket.
3. Cables take their colour from their kind unless the caller gives one.
4. A `SynthPanel` can take a dropped file, and shows the drop well while one is dragged
   over it.
5. Normalled connections: drawn on the panel as a normalling line, and in the patch list
   as defaults.

## Phases

0. **Bits.** Classify and extract the bits, with the showcase "Bits" story. Planned in
   [the bits plan](2026-12-08-bits.md).
1. **Rack view, three Milks.**
   - The switcher button, and the three screens with their bezels.
   - The Track, Milk A, B and C, Mix and Outputs modules.
   - The normalled default patch, and repatching by pointer, touch and keyboard.
   - MP3 and `.milk` drops.
   - The Main dissolve.
   - The three-preset gate.

   It is the same session as Player and DJ, so switching views keeps the track playing.
2. **Mixing by plugging.** The Beat module and Mix's fade input, and Mix blend modes
   beyond a crossfade.
3. **Keeping a patch.** Save and restore the patch and module order locally; add and
   remove modules; Disco mode on Main.

## Verification

Phase 1 is done when:

- A fresh Rack view plays a track with two presets mixed on Main and the third waiting
  on a monitor.
- Every patch change shows on its screen within a frame, with no audio glitch.
- Switching between Player, DJ and Rack during playback keeps the track and its position.
- A sleeping Milk costs no GPU time, measured.
- The three-preset long-run numbers match DJ mode's.
- The keyboard path reaches and patches every socket.
- Screenshots show the view in dark, light and forced colours, at desktop and narrow
  widths.

## Decisions, 2026-12-08

- Three presets in phase 1, behind the measurement gate.
- All three screens are patchable.
- Swapping what feeds Main dissolves.
- One track: this is an audio player with a MilkDrop mixing capability.
- Every small part, down to the screws, is a library component.
