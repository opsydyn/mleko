# effect-knobs backlog

Controls and improvements not yet built. Each entry says what it is for and what done looks like, so it can be picked up without the conversation that produced it.

## Open

Noted while building the controls:

- **Scroll-wheel adjustment** for knobs and faders. Effect UI has no element wheel event, so it needs a mount.
- **Glass-capped knob**, the knob counterpart of the fader's frosted cap.
- **Headless parts.** `Knob`, `Fader`, `JogWheel` and `Pad` draw their own skins. A `parts` form would let a caller supply the markup and keep the behaviour.
- **Detent ticks and haptics.** A short click through Web Audio and `navigator.vibrate` where the device has it, when a control crosses its detent.
- **A top speed for the jog wheel**, if an unbounded flick turns out to coast too far under a real hand.
- **Distribution.** Publish as a package, or offer copy-the-source installs as a registry. Not decided.
- **A latching kill switch.** The one built is momentary: it kills only while held. A latching form would stay thrown until reset and needs a `killed` prop from the caller.
