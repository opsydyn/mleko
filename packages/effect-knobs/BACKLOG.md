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
- **Pattern matching everywhere.** The library and its showcase decide by `Match`, `Option` and `Boolean.match` all the way down: `no-ternary`, `no-if-statement`, `no-switch-statement`, `no-try-catch` and `no-call-tower` are enforced for `packages/effect-knobs` and for the showcase. `no-ternary` and `no-if-statement` are to be enforced across the workspace; 130 findings remain (playground 64, `packages/webgpu` 48, `packages/widmo` 18). Convert each area, then move the two rules out of the adoption backlog in `oxlint.config.ts`.
- **The rest of the Effect lint backlog.** 23 rules from `@opsydyn/oxlint-effect` are still off, with 596 findings; `oxlint.config.ts` lists each with its count. The largest are `no-magic-domain-string` and `prefer-extracted-concept`.
- **Mutants that survive.** `bun run knobs:mutants` runs mutant.cafe over the library and writes what no test noticed to `packages/effect-knobs/mutants.out/missed.txt`. It is advisory, and not part of `bun run check`, because a run takes several minutes. On 1 December 2026 the tests caught 561 of 597. About 36 survive: roughly half are drawing only (selector angles, panel noise, hazard stripes, step-key colours), and at least six are equivalent mutants, where the break is the same value as the real code. `--advisory` has to stay while those exist, because mutant.cafe has no way to mark one as accepted.
- **Newtypes and optics in the controls.** ADRs [0006](../../docs/adr/0006-audio-in-idiomatic-effect.md) and [0007](../../docs/adr/0007-gpu-packages-rework.md) favour newtypes for quantities and optics for updates in the audio and GPU packages. The controls have the same shape of problem and no ADR of their own: a travel in 0 to 1, a value in the caller's units, turns, pixels and milliseconds are all `number`, and the reducers update nested models with object spreads. Decide whether the library follows, and if so start with `Position` and `Value` in `motion.ts`, where `toValue` and `toPosition` already convert between them.
- **More for the jack.** `Jack` is built, and the player's line-in uses it to drive the picture from a live input. Still to do: a headless form, as the other controls have; choosing between several inputs, since it opens the browser's default; and an output jack for a headphone cue, which needs the browser to route audio to a chosen device and is not supported everywhere.
- **More icons.** The set has 21, drawn by the rules in `ICONS.md` at the root of the repository. There is no settings or sync icon yet, the legends on the panels are still text alone, and only `PushButton` takes an icon.
