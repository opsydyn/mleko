# Give Mleko a promo site at mleko.app, built from effect-knobs islands in Astro

Proposed, 2026-12-06. The site is built and checked locally; it has not been deployed. The plan is [docs/plans/2026-12-06-mleko-promo-site.md](../plans/2026-12-06-mleko-promo-site.md).

## Context

Mleko is live at `mleko.opsydyn.xyz`, and the user owns `mleko.app` in the same Cloudflare account. The app opens straight onto an instrument, which needs WebGPU and says nothing about itself. There is nowhere that says what Mleko is, shows it, and works in any browser.

effect-knobs is brand-free, so the Mleko brand cannot go in its showcase. `@opsydyn/astro-effect-ui` renders Effect UI components in Astro, on the server and as islands. It has only pre-releases; the latest is `1.0.0-next.6`.

## Decision

- **A third site, `apps/promo` (`@mleko/promo`).** One page and a 404, `output: "static"`. It links to the app where it is today; moving the app to a `mleko.app` host is a separate decision.
- **Its controls are effect-knobs islands.** Four islands, each an Effect UI component handed to Astro by the adapter: a tempo readout in the header, a deck, a mixer and pads. Nothing on the page draws a control of its own.
- **Islands share state through Effect Atom.** Each island is its own Effect UI root. `src/islands.ts` names one service, `AtomRegistry`, and the adapter's client runtime provides it once for the page, so every island reads and writes the same registry. Five atoms are shared with `UiAtom.share`: tempo, transport, crossfader, the loop's position, and the step pattern. A component reads them through `reads` and writes them with the key's `set` Command. Everything else stays in a component's own Model.
- **The deck is the clock.** While the transport runs, the deck moves the position atom on every animation frame, and the other islands derive the beat, the step and the meters from it with pure functions. Until the deck has started in the browser, nothing moves.
- **Pleat styles everything, and each page carries the rules it uses.** Islands and page sections are styled with `Style`, `Var` and `When`. The server draws the islands with Pleat class names, and the adapter leaves the head to Astro, so `layouts/Page.astro` renders its slots to strings first and puts `Sheet.styleTag(html)` in the head. The desk is styled before any script runs.
- **No sound.** The controls move and light, driven by the loop's position. The app is one link away.
- **The hero is a silent recorded loop** of the live app's demo, with a still as its poster. It pauses, and shows its controls, for a reader who asked for reduced motion.
- **The brand's character is held back.** The site uses the wordmark, the tagline and the four abstract marks.
- **Deployment follows ADR 0010.** `infra/promo` (`@mleko/promo-infra`, stack `mleko-promo`) deploys `Cloudflare.Website.Astro("Promo")`. Stage `prod` attaches `mleko.app` and redirects `www.mleko.app` to it; other stages are on workers.dev. State is in `mleko-state-store`, with the `tech-radar` profile, and deploys go through `infra/deploy.ts`.
- **The adapter is pinned exactly**, at `1.0.0-next.6`.

## Consequences

- The adapter's `effect` peer is `~4.2.0`. Moving the workspace to a later Effect minor needs a new adapter release first, or the promo site holds the workspace back.
- The adapter documents no Atom pattern. Sharing a registry through its client runtime follows from its API and Effect UI's, and `apps/promo/browser/desk.spec.ts` is what holds it: a knob in one island must move a display in another.
- `www`'s redirect is a rule in the `mleko.app` zone's dynamic-redirect phase, which Alchemy's Worker resource then owns. A redirect rule added to that zone by hand could be overwritten by a deploy.
- `astro preview` puts itself in the background when no terminal is attached, so the browser test serves the built folder with `vite preview`.
- `bun run check` gains `promo:browser` (which builds first), the promo unit tests under `:test`, and `promo-infra:typecheck`.
- The hero's loop is a recording, so it goes out of date when the app's look changes. It is re-recorded by hand.
- The page claims only what the app does today. It does not mention MIDI, which effect-knobs supports and the app does not use.

## Alternatives

- **Mount controls with `BrowserHost.mountEffect`, as the showcase does.** No new dependency, but nothing is drawn until the script runs, and each mount would need its own way to share state.
- **One island for the whole desk.** State sharing becomes a Model, but the page loads the whole desk at once and the adapter's per-island hydration is unused.
- **Run the WebGPU engine in the hero.** It shows the real thing, at the cost of the engine in the bundle and a fallback where WebGPU is missing. The loop shows the same picture everywhere.
