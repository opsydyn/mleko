# Changelog

## Unreleased

- `Sleeve`: a track's artwork, or, for a track with none, a face drawn for its genre with the genre named on it. Three layouts (`Cover`, `Strip`, `Card`), four statuses (`Empty`, `Reading`, `Tagged`, `Failed`), and a `Refused` event for a picture that cannot be drawn. It displays tags the caller has already read.
- `Waveform` takes an optional `grid`: the track's beats, drawn as beat ticks, bar lines, four-bar lines and flagged phrase lines. Each tier is drawn only where the bar is wide enough to keep its lines 6px apart. `gridBeats` turns a followed beat (stretches of tempo, each with a time a beat falls on) into the positions it takes, through tempo changes and in half or double time. `gridBeatAt` finds the beat nearest a place in the track, for a grid whose bars are counted from where the DJ sets bar 1.
- `StatusLine`: a one-line message display in the display face, announced as a status. It keeps to one line, cuts a long message short, and scales with `--status-unit`.
- `Ticker`: a line of text that is never cut short. Wider than its room, it travels to its end and back; with motion reduced it stays still and its tooltip holds the whole line.
- `Legend` takes a `size` (`Small`, `Medium`, `Large`) and a `tone` (`Dim`, `Ink`, `Accent`). No legend is drawn under 9px unless the surface lowers `--surface-legend-floor`, and a surface scales its legends together by setting `--surface-legend-unit`.
- `faces`: the two type faces of the library, `engraved` for what is printed on a panel and `display` for what a display reads out. The legends of `Toggle` and `Selector` are now in the engraving face, in capitals.
- `genreFamily` and `genreFamilies`: the 14 families a genre's name is drawn as, and `Unknown` for the rest.

## 0.1.0

The first packaged version, distributed as a tarball. See the README for how to install it beside its peers.

- Drawn controls: `Knob`, `Fader`, `JogWheel`, `Pad`, `KillSwitch`, `Selector`, `Toggle`, `PushButton`, `StepRow`.
- Displays: `Lcd`, `Led`, `Meter`, `Waveform`.
- Surfaces: `Panel`, `Section`, `Inset`, `Legend`, in three finishes and four colourways.
- Headless forms: `HeadlessSlider`, `HeadlessJogWheel`, `HeadlessPad`, `HeadlessChoice`, `HeadlessButton`, `HeadlessStepRow`, `HeadlessKillSwitch`.
