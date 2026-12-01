# effect-knobs backlog

Controls and improvements not yet built. Each entry says what it is for and what done looks like, so it can be picked up without the conversation that produced it.

## Hardware a TR-808 has that the library does not

From comparing the controls built so far against a Roland TR-808's front panel. In the order they would be most useful to build.

- **Rotary selector.** A knob that clicks between a fixed set of named positions, as the instrument and mode selectors do. The knob built has one detent on a continuous range; this has only detents, a pointer, and a legend printed round it. It should be a radio group to assistive technology, not a slider.
- **Toggle and slide switches.** Two- and three-position switches: the variation switch (A, AB, B) and the small pairs that choose between two voices on one channel. Nothing built has discrete positions thrown by a lever.
- **Push button.** A hard key that is simply pressed, such as Start/Stop and Tap, optionally with an LED. The kill switch and the pads both carry more behaviour than this.
- **Scale markings for knobs.** The printed ticks and numbers round a knob, as on the 808's tempo dial. The knob draws a lit ring but no legend, so a value cannot be read off it at a glance.

Not on an 808, but still missing from the deck: a **level meter**, a ladder of LEDs showing signal level per channel. It is the one control in the original plan that was never built.

Built since: the indicator LED, the step key and the sixteen-step row.

Already covered: the 808's many level, tone, decay and tuning knobs are the knob as built, in other sizes and cap colours. It has no display and no faders.

## Open

Noted while building the controls:

- **Headless parts.** `Knob`, `Fader`, `JogWheel` and `Pad` draw their own skins. A `parts` form would let a caller supply the markup and keep the behaviour.
- **Distribution.** Publish as a package, or offer copy-the-source installs as a registry. Not decided.
- **A latching kill switch.** The one built is momentary: it kills only while held. A latching form would stay thrown until reset and needs a `killed` prop from the caller.
