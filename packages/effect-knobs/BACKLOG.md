# effect-knobs backlog

Controls and improvements not yet built. Each entry says what it is for and what done looks like, so it can be picked up without the conversation that produced it.

## Hardware a TR-808 has that the library does not

Everything found by comparing the library against a Roland TR-808's front panel is now built: the indicator LED, the step key and sixteen-step row, the rotary selector, the toggle switch, the push button, and the scale printed round a knob. The level meter, which was in the original plan and is not an 808 part, is built too. The 808's many level, tone, decay and tuning knobs are the knob as built, in other sizes and cap colours.

## Built since

- **Headless parts.** `HeadlessSlider`, `HeadlessJogWheel`, `HeadlessPad`, `HeadlessChoice`, `HeadlessButton`, `HeadlessStepRow` and `HeadlessKillSwitch` keep the behaviour and hand the caller parts for their own elements and the numbers to draw from. The drawn controls run the same code. The showcase's Headless parts page draws all seven with its own markup. The displays (LCD, LED, meter, waveform) have no headless form: they are drawn from pure functions the library already exports.
- **Surfaces.** The fader's cap is smoked glass with a dark edge, so it reads on cream as well as graphite. The grain of each finish is generated noise, drawn out sideways for brushed and satin.
- **A latching kill switch.** `latching` and `killed` props: one press throws it, and it stays thrown until pressed again or the guard is closed on it.

## Open

- **Distribution, last.** This is the only item left. Copy-as-source was chosen on 1 December 2026 and then set aside the same day: the controls share so much code that copying one means copying the core, and the ergonomics and developer experience of that may be worse than a package. The current leaning is a package. Either way it needs Pleat and Effect UI available from a registry, which today they are not.
