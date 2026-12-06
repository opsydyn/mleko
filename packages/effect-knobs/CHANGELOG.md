# Changelog

## Unreleased

- `Sleeve`: a track's artwork, or, for a track with none, a face drawn for its genre with the genre named on it. Three layouts (`Cover`, `Strip`, `Card`), four statuses (`Empty`, `Reading`, `Tagged`, `Failed`), and a `Refused` event for a picture that cannot be drawn. It displays tags the caller has already read.
- `genreFamily` and `genreFamilies`: the 14 families a genre's name is drawn as, and `Unknown` for the rest.

## 0.1.0

The first packaged version, distributed as a tarball. See the README for how to install it beside its peers.

- Drawn controls: `Knob`, `Fader`, `JogWheel`, `Pad`, `KillSwitch`, `Selector`, `Toggle`, `PushButton`, `StepRow`.
- Displays: `Lcd`, `Led`, `Meter`, `Waveform`.
- Surfaces: `Panel`, `Section`, `Inset`, `Legend`, in three finishes and four colourways.
- Headless forms: `HeadlessSlider`, `HeadlessJogWheel`, `HeadlessPad`, `HeadlessChoice`, `HeadlessButton`, `HeadlessStepRow`, `HeadlessKillSwitch`.
