# Plan: the Mleko promo site, at `mleko.app`

Status: built and checked locally (2026-12-06), uncommitted and not deployed. The user
answered section 9 the same day; the answers are recorded there, and section 10 says what
was built and where it differs from the sections above it. The decision record is
[ADR 0011](../adr/0011-mleko-promo-site.md).

## 1. What it is

A small Astro site that says what Mleko is, shows it, and sends people to the app. It is
the third site in this repository, beside Mleko itself (`apps/playground`,
<https://mleko.opsydyn.xyz>) and the effect-knobs showcase (`apps/showcase`,
<https://effect-knobs.opsydyn.xyz>). effect-knobs is brand-free, so this is the one place
the Mleko brand is used in full.

The controls on the page are real effect-knobs components, mounted as Astro islands through
`@opsydyn/astro-effect-ui`, styled with Pleat, and sharing state through Effect Atom.

## 2. What was read

- `@opsydyn/astro-effect-ui` is at `1.0.0-next.6` (3 December 2026); there is no stable
  release. Its peers are `astro >=5 <8` and `effect ~4.2.0`, which this workspace meets
  (Astro 7.4.13, Effect 4.2.0). It has no other dependencies and imports Effect UI as
  `effect/ui`, the same way effect-knobs does.
- An island is an `Html.component` wrapped with `astroComponent` (or the one from
  `defineIslands<Services>()` when it needs services), default-exported, and used in an
  `.astro` page with a client directive. The server renders every island's markup; the
  browser hydrates it. Props must be serialisable.
- The adapter's README says nothing about Effect Atom or Pleat. What it does give is one
  client runtime per page: `islands.clientRuntime({ layer })` is built once, when the
  first island starts, and every island on the page runs in it. Effect UI's own
  `UiAtom.share` (in `effect/ui`, 4.2.0) needs only an `AtomRegistry` in a reader's
  services. So one `AtomRegistry` in the client runtime's layer is what makes atoms
  shared across islands. This is the design in section 5; it is inferred from the two
  APIs, not copied from a documented example, so step 1 of the build proves it first.
- Pleat inserts a style's rules the first time a browser view uses it. For markup rendered
  on the server it has `Sheet.styleTag(html)`, which the adapter does not call (Astro
  owns the head). Section 6 covers this.
- A brand pack is in `~/Downloads/mleko-svg-assets`: wordmarks, the tagline "a little of
  the old ultra-effect.", a character, four marks (eye, hat, milk drop, triangle), a
  favicon, and the palette: black `#090807`, orange `#FF5500`, cream `#FAEDDA`, eye
  accent `#A8B5B6`.

## 3. Structure

```
apps/promo/                      package @mleko/promo, moon project `promo`
  astro.config.ts                effectUi({ runtime }), the Pleat and effect-knobs aliases
  package.json  moon.yml
  public/_headers  public/favicon.svg
  src/
    brand/                       the SVGs used, copied from the asset pack; palette.ts
    styles/                      tokens.ts (Var), page.ts, type.ts (Style, When)
    state/
      desk.ts                    the atoms and their shared keys
      desk.test.ts               property tests for the pure parts
    islands.ts                   defineIslands<AtomRegistry>()
    effect-ui.client.ts          the client runtime: AtomRegistry.layer, Pleat's layer
    effect-ui.server.ts          the server runtime: the same registry layer
    islands/
      deck/{main.ts,app.ts}      the platter and transport
      mixer/{main.ts,app.ts}     the faders, EQ, kills and meter
      pads/{main.ts,app.ts}      the pads and the step row
      readout/{main.ts,app.ts}   the header's tempo display
    layouts/Page.astro
    pages/index.astro  pages/404.astro
infra/promo/                     package @mleko/promo-infra, moon project `promo-infra`
  alchemy.run.ts  package.json  moon.yml  tsconfig.json
```

One page and a 404. A promo site for one product does not need more yet; a changelog or a
docs section can be added as pages later without changing the structure.

## 4. The page

The look is Mleko's own "Mleko" skin: the brand's near-black ground, cream text, orange as
the single accent, the playground's monospace for labels and readouts, and the controls on
cream matte panels (`colourway: "Cream"`, `finish: "Matte"`, the dress the app's Mleko
theme uses). Decks are CD players: the platter is a disc, with no tonearm.

Copy outline, top to bottom. Final wording is checked against the README and the ADRs
when it is written, so the page claims only what the app does.

1. **Header.** Wordmark (cream, orange dot). A small tempo readout island. "Open Mleko".
2. **Hero.** The tagline as the headline: "a little of the old ultra-effect." One
   sentence: Mleko is a music visualiser and a two-deck DJ desk that runs in the browser,
   on WebGPU, with your own files. Primary button "Open Mleko"; secondary "See the
   controls" (the showcase). Beside it, a picture of the app (question 4).
3. **The desk.** "Put your hands on it." Three islands on one cream panel: the deck, the
   mixer, the pads. They are live and wired to each other (section 5). A line under them
   says the app's desk is built from these same controls.
4. **What it does.** Four short blocks, each with one of the brand marks:
   - Eye: MilkDrop presets on WebGPU. Drop a `.milk` file on the picture.
   - Hat: two CD decks, pitch, nudge, hot cues, a crossfader that mixes sound and picture.
   - Drop: your files stay in the browser. Nothing is uploaded.
   - Triangle: tempo matching, headphone cue on four-channel outputs, MIDI controllers.
5. **What you need.** A browser with WebGPU (Chrome or Edge on a desktop). Said plainly,
   before the button, so nobody opens the app on a phone that cannot run it.
6. **Built with.** effect-knobs (link to the showcase), Effect, WebGPU. Two sentences.
7. **Footer.** Wordmark, the app link, the showcase link, the source link (question 6).

The 404 page is the header, "Nothing is at this address", and a link home.

### effect-knobs components used

| Island  | Components                                                                 |
| ------- | -------------------------------------------------------------------------- |
| Readout | `Lcd` (BPM), `Led` (beat)                                                  |
| Deck    | `JogWheel` (disc platter, no arm), `PushButton` (play, cue), `Lcd`, `Waveform` |
| Mixer   | `Fader` (two channels, crossfader), `Knob` (tempo, three EQ), `KillSwitch`, `Meter` |
| Pads    | `Pad` (four hot cues), `StepRow`, `Toggle` (Run/Stop)                      |
| Around  | `Panel`, `Section`, `Inset`, `Legend`, `Lighting`, `Icon`, `StatusLine`    |

All of these exist in the library today. If building shows one cannot do what the page
needs (for example a `Panel` option), the library is extended first, with its own tests,
and the page uses the result. No control is drawn by the promo app itself.

## 5. Islands and atoms

Shared state is three atoms in `src/state/desk.ts`, each shared with `UiAtom.share` under
a name and a schema:

| Atom        | Type                          | Written by                    | Read by                         |
| ----------- | ----------------------------- | ----------------------------- | ------------------------------- |
| `tempo`     | BPM, a branded number 60..180 | Mixer's tempo knob, Deck's jog | Readout, Deck, Pads             |
| `transport` | `"Run" \| "Stop"`             | Deck's play, Pads' toggle     | Readout, Deck, Mixer, Pads      |
| `mix`       | crossfader position, -1..1    | Mixer's crossfader            | Deck (which side is lit), Mixer |

Everything else (a knob's angle, a pad's hold, the step pattern) is each component's own
Model. Only what two islands must agree on is an atom.

Each island lists the keys it reads in `reads` and writes with the key's `set` Command.
`src/islands.ts` names the one service, `AtomRegistry`; the client runtime provides
`AtomRegistry.layer`, so every island on the page reads and writes the same registry. The
server runtime provides its own, so the prerendered markup shows the atoms' first values.

The beat is not an atom. Each island derives it from `tempo`, `transport` and the clock
with one pure function, `beatAt`, so there is no fourth thing to keep in step.

There is no sound on this site (question 5). The meter and waveform are driven by a
made-up signal from `beatAt`, as the showcase's stories are.

Hydration: `client:load` for the header readout and the deck, `client:visible` for the
mixer and pads. An island that fails shows the adapter's fallback and a `StatusLine`
message; the page's text and links work with no script at all.

### Tests

- Property tests (fast-check) for `beatAt`, the BPM newtype's bounds, and the crossfader's
  lit side: total over their inputs, monotonic where they should be, and stable at the
  ends.
- An Effect UI `Scene` test per island with `.shared(Key, value)`, asserting what it
  shows for a given tempo and transport and which `set` it issues on input.
- One Playwright test on the built site: turning the mixer's tempo knob changes the
  header's readout. This is the only test that proves atoms cross islands, so it is the
  one that must not be skipped.
- Decisions use `Match`, `Option` and `Result`; `apps/promo/src` joins the oxlint override
  that makes `if`, `switch` and the conditional operator errors.

## 6. Styling

`Style`, `Var` and `When` from `@pleat/core` and `css` from `@pleat/ui` style every
island and, through `cssClass`, the page's own sections: `tokens.ts` holds the palette
and spacing as `Var`s, `When` carries the breakpoints, reduced motion and forced colours.
The `.astro` files hold structure and copy, and only the few rules Pleat cannot express
from a class (the `:root` colour scheme, `@font-face` if a face is added).

The risk: islands are rendered on the server with Pleat class names, and those classes
need their rules in the page before the script runs, or the desk flashes unstyled. The
intended fix is for `Page.astro` to render its body first and put `Sheet.styleTag(html)`
in the head, so each page carries exactly the rules it uses. Build step 1 tries this. If
Astro's render order does not allow it, the fallback is `Sheet.styleTag()` with every
rule (a few kilobytes), and the last resort is `client:only` for the three desk islands,
which costs their server-rendered markup. Whichever is used is written down in the ADR.

## 7. Deployment

A third stack, the same shape as `infra/showcase`:

- `infra/promo`, package `@mleko/promo-infra`, stack `mleko-promo`, resource `Promo`.
- `Cloudflare.Website.Astro`, `rootDir: "../../apps/promo"`, compatibility date pinned,
  `assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" }`, memo
  including `../playground/pleat.ts`.
- Stage `prod` attaches `mleko.app` (question 2); every other stage is workers.dev only.
- State in `mleko-state-store`, the `tech-radar` profile, versions from the root's
  `infra` catalog, deploys through `infra/deploy.ts` and its production gate.
- `apps/promo/public/_headers`: the showcase's three rules.

Workspace wiring, each the way the showcase is wired:

- `package.json`: the `apps/promo` workspace; `apps/promo/src` in `lint`, `format` and
  `format:fix`; `promo:build`, `promo:test` and `promo-infra:typecheck` in `check`;
  `promo` and `promo:build` scripts.
- `moon.yml`: the same paths in `root:lint` and `root:format`. `.moon/workspace.yml`:
  `promo` and `promo-infra`.
- `.fallowrc.json`: the workspace pattern, and the adapter's runtime modules as entries.
- `tsconfig.json`: `apps/promo/src`. `oxlint.config.ts`: the pattern-matching override.
- `infra/README.md`: the third row. A new ADR 0011 for the promo site: why a separate
  site on `mleko.app`, the pre-release adapter and how it is pinned, and the Pleat
  server-rendering choice.

One new dependency, pinned exactly: `@opsydyn/astro-effect-ui@1.0.0-next.6`. It is a
pre-release whose `effect` peer is `~4.2.0`, so a later Effect minor needs a new adapter
release first. `astro` 7.4.13 is already in the workspace.

## 8. Order of work

Each step that installs, commits, or touches Cloudflare waits for its own go-ahead.

1. **Spike** (after `bun install`): one page, two islands, one shared atom, one Pleat
   style. Proves atoms cross islands and settles section 6. Screenshot.
2. Tokens, layout, header, hero, footer, 404. Screenshots at phone and desktop widths.
3. `state/desk.ts` with its property tests.
4. The four islands with their Scene tests. Screenshots.
5. The Playwright test on the built site.
6. `infra/promo`, the workspace wiring, ADR 0011, `infra/README.md`.
7. `bun run check`. Then, on the user's word: commit, `bun run plan`, a `live_$USER`
   deploy, the README's after-deploy checks, and only then production.

## 9. Open questions

1. **Name.** `apps/promo`, `@mleko/promo`, `@mleko/promo-infra`, stack `mleko-promo`?
2. **Hosts.** Proposed: the apex `mleko.app` serves the site and `www.mleko.app`
   redirects to it. The redirect is a second Cloudflare resource; the alternative is the
   apex only, with `www` left unset.
3. **Where "Open Mleko" goes.** Proposed: `https://mleko.opsydyn.xyz`, as it is today.
   The alternative is to move the app to `app.mleko.app`, which is a change to
   `infra/mleko` and its own decision.
4. **The hero picture.** Proposed: a still of the real app (First Light and the desk),
   taken from the live site. Alternatives: a short silent loop recorded from it, or the
   WebGPU engine running live in the page, which adds the engine to the bundle and a
   fallback for browsers without WebGPU.
5. **Sound.** Proposed: none on this site; the controls move and light but play nothing,
   and the app is one click away.
6. **Source link.** `github.com/opsydyn/mleko` exists but is empty. Proposed: leave the
   link out until something is pushed.
7. **The character.** The asset pack's character and tagline are a plain nod to a 1971
   film. On a public commercial-looking domain that is a likeness question the user
   should decide knowingly. Proposed: use the wordmark, the tagline and the four abstract
   marks; hold the character back unless the user says to use it.
8. **Analytics.** Proposed: none.

### Answers (2026-12-06)

1. The names as proposed.
2. The apex serves; `www` redirects.
3. Not asked; the proposal stands: the button opens `https://mleko.opsydyn.xyz/`.
4. **A silent recorded loop**, not a still.
5. Not asked; the proposal stands: no sound.
6. Not asked; the proposal stands: no source link yet.
7. The character is held back.
8. Not asked; the proposal stands: no analytics.

Questions 3, 5, 6 and 8 were built as proposed and are the user's to overturn.

## 10. What was built

Everything in sections 3 to 7, with these differences:

- **The loop's position is an atom, and so is the step pattern.** Section 5 had each island
  derive the beat from the tempo and its own clock. Islands start at different times, so
  their clocks would disagree. The deck now moves one `position` atom while it runs, and the
  rest follow it. The pads' step row writes a `pattern` atom that the mixer's meters play.
  That makes five atoms: tempo, transport, mix, position, pattern.
- **The Pleat risk in section 6 is settled by the first option.** `Page.astro` renders its
  slots first and inlines `Sheet.styleTag(html)`, so each page carries only its own rules.
- **`www` needs no second resource.** Alchemy's `domain` option takes
  `{ name, redirects }`; the redirect is a rule Alchemy keeps in the zone.
- **No MIDI in the copy.** The app does not use it. The fourth block is about playing out:
  the audience picture, the line in and the headphone cue.
- **The mixer has no EQ knobs.** They would have turned and changed nothing, on a site
  with no sound. It has the tempo knob, two channel faders with meters, the crossfader
  and the kill switch.
- **Tests.** Fifteen properties and examples for the desk's arithmetic
  (`src/state/desk.test.ts`), and four browser tests on the built site
  (`browser/desk.spec.ts`). The per-island Scene tests of section 5 are not written: the
  islands hold almost no logic of their own, and the browser tests cover what they show.
  No newtype for BPM either; `heldTempo` holds any number to the knob's travel.
- **The browser test serves the build with `vite preview`**, because `astro preview`
  backgrounds itself without a terminal.
- **Not done:** no dev-server entry in `.claude/launch.json` (this session may not edit
  it), no mutation run, and nothing tried in Safari or Firefox or with forced colours.
