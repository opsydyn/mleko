# effect-knobs backlog

Controls and improvements not yet built. Each entry says what it is for and what done looks like, so it can be picked up without the conversation that produced it.

## Hardware a TR-808 has that the library does not

Everything found by comparing the library against a Roland TR-808's front panel is now built: the indicator LED, the step key and sixteen-step row, the rotary selector, the toggle switch, the push button, and the scale printed round a knob. The level meter, which was in the original plan and is not an 808 part, is built too. The 808's many level, tone, decay and tuning knobs are the knob as built, in other sizes and cap colours.

## Built since

- **Headless parts.** `HeadlessSlider`, `HeadlessJogWheel`, `HeadlessPad`, `HeadlessChoice`, `HeadlessButton`, `HeadlessStepRow` and `HeadlessKillSwitch` keep the behaviour and hand the caller parts for their own elements and the numbers to draw from. The drawn controls run the same code. The showcase's Headless parts page draws all seven with its own markup. The displays (LCD, LED, meter, waveform) have no headless form: they are drawn from pure functions the library already exports.
- **Surfaces.** The fader's cap is smoked glass with a dark edge, so it reads on cream as well as graphite. The grain of each finish is generated noise, drawn out sideways for brushed and satin.
- **A latching kill switch.** `latching` and `killed` props: one press throws it, and it stays thrown until pressed again or the guard is closed on it.

## Open

- **Publish to npm.** Decided in [ADR 0005](../../docs/adr/0005-distributing-effect-knobs.md). Stage 1 is built: the package builds to `dist`, packs to a tarball, and `bun run knobs:pack-check` installs that tarball into a clean project and drives it in a browser. Stage 2 is publishing, and waits until `@effect/ui`, `@pleat/core` and `@pleat/ui` are on npm. Check with `npm view`; none were on 1 December 2026.
- **Somewhere to release from.** The repository has no git remote, so the tarball has no release to be attached to.
- **Ask Pleat's maintainers** whether an npm release with a built `dist` is planned. Until then every consumer must read Pleat from source.
- **Effect lint adoption.** `@opsydyn/oxlint-effect` is on, with its Effect UI strict rules, and 96 of its 121 rules are enforced. The other 25 had 827 findings across the workspace on 1 December 2026 and start off; `oxlint.config.ts` lists each with its count. Most are style rules (`no-ternary`, `no-if-statement`, `no-magic-domain-string`, `prefer-extracted-concept`). Decide per rule whether to fix the code or leave the rule off for good.
