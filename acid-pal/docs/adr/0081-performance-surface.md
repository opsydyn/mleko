# ADR 0081 · A performance surface for Chain Studio

## Context

A player needs to reach Stop, Keep Bar, the two voices and the pattern pads
without looking for them after a change of transport state. The first page
previously gave those controls the same weight as project management, section
editing, export and version selection. Mac users also need to know which
session a control will change.

## Decision

Open Chain Studio in **Perform**. Show Jam with Astra beside the transport and
keep the two six-dial strips visible. Leave the score editor, routing detail
and file operations in **Edit**. Use **Review** for takes, moments, comparison
and history. Retain common controls in the same document. Selecting a view
does not change the instrument, start a pass or create a new version. Keep
audition and merge decisions visible until the musician finishes them.

Use the same Effect Knobs panel, keys, dials, meter and LCD in WebKit and the
browser. Lime identifies Astra and amber identifies the player. A separate
Hold indicator describes ownership. REC, KEYS, MIDI, HOLD and REPLY reflect
the existing session state. Input readiness requires engine acknowledgement.
Keep Acid Man on the display with his existing projection and Escape behaviour.

At desktop sizes keep Stop, both strips and the 16 pads fixed across a jam,
mark, stop and replay. At 1620 CSS pixels and wider the rails sit beside
the mixer. On shorter displays give the playing controls priority over routing
detail. Small phones keep a scrolling layout. Full editing and expanded
history can also scroll. Avoid shrinking the entire panel with a transform
or cropping controls to pass a viewport check.

Give each pad, bar and step rail one Tab stop. Use the Effect Knobs step
helper for arrows, Home and End, with the current visual column count.
Navigation alone must never launch a pattern or edit a step. In the ACID PAL
button wrapper, handle assistive clicks that arrive without a physical press.
Effect UI marks these with an empty pointer type. Effect Knobs retains the
physical pointer and keyboard paths so one press produces one action. Let focused
controls own Space. Preserve Space for background transport and projection.
Ignore the gain dials' double-click reset so a slip cannot change either
level. Reset Mix remains explicit.

Require confirmation to clear the transport. Keep both A and B in the
local journal first. Reuse an identical saved pair to avoid invalidating
plans with duplicate versions. Failure to capture leaves both takes loaded.
Local history and recovery storage still need an explicit file export for
portability.

The Mac Performance window and its ⌘K panel share one session. ⌘J opens
Chain Studio with its own score. The panel only accepts wheel input on a
focused dial in the key window. Hiding it returns to the invoking document.

## Verification

Run the [Mac testing guide](../mac-testing.md). The Countercurrent
[Perform check](../../player/check_perform.py) samples actual button and
dial geometry and exercises keyboard launch, a live note, marking a complete
bar, cancelling Clear and replay. The [rail check](../../player/check_chain_rails.py)
covers wrapped rows and partial pages. The [punch check](../../player/check_chain_punch.py)
compares both take strings after clearing and saving history. Test playback
on a real output device separately from browser layout and offline rendering.
