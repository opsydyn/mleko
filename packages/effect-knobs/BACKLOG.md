# effect-knobs backlog

Controls and improvements not yet built. Each entry says what it is for and what done looks like, so it can be picked up without the conversation that produced it.

## Hardware a TR-808 has that the library does not

Everything found by comparing the library against a Roland TR-808's front panel is now built: the indicator LED, the step key and sixteen-step row, the rotary selector, the toggle switch, the push button, and the scale printed round a knob. The level meter, which was in the original plan and is not an 808 part, is built too. The 808's many level, tone, decay and tuning knobs are the knob as built, in other sizes and cap colours.

## Open

Noted while building the controls:

- **Headless parts.** `Knob`, `Fader`, `JogWheel` and `Pad` draw their own skins. A `parts` form would let a caller supply the markup and keep the behaviour.
- **Distribution.** Publish as a package, or offer copy-the-source installs as a registry. Not decided.
- **Surfaces, what is left.** Panels, sections, insets and legends are built, with three finishes and four colourways, and the showcase's full deck is laid out on them. The player's transport is on a panel too. Still to do: give light colourways a fader cap that stands out, since the glass cap is pale on cream; and try a generated noise texture for the grain, which is drawn with CSS gradients for now.
- **A latching kill switch.** The one built is momentary: it kills only while held. A latching form would stay thrown until reset and needs a `killed` prop from the caller.
