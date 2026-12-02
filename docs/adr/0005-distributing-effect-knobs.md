# Distribute effect-knobs as one package, published once its peers are on npm

Accepted, 2026-12-01. Stage 1 is built; stage 2 waits on the peers. Amended 2026-12-02: Effect UI now ships inside `effect`, so stage 2 waits on Pleat alone.

## Amendment, 2 December 2026

Effect 4.2.0 ships Effect UI inside `effect`, as `effect/ui`, `effect/ui/html` and their `testing` modules. `@effect/ui` was never published to npm. The workspace moved to `effect` 4.2.0 the same day: every import of `@effect/ui` became `effect/ui`, the vendored Effect UI tarball was removed, and the package's peers are now `effect`, `@pleat/core` and `@pleat/ui`.

What follows from that:

- The table below is out of date on one row. `@effect/ui` is no longer a dependency of anything we write.
- Stage 2 now waits only on `@pleat/core` and `@pleat/ui` reaching npm.
- The consequence about re-verifying against a moving Effect UI commit is replaced by an ordinary version range on `effect`.
- One wrinkle remains. Pleat 0.2.0, at the commit we vendor and at its repository's head on this date, still declares `@effect/ui` as a peer, though it imports nothing from it. An install then fails looking for a package that does not exist. The workspace and the fixture both carry an `overrides` entry pointing `@effect/ui` at `effect`, and the install page tells consumers to do the same. It goes when Pleat drops the peer.


## Context

`effect-knobs` is a workspace package that exports TypeScript source (`"exports": "./src/index.ts"`, `"private": true`). Its backlog is closed except for distribution. Two ways to hand it to other projects were discussed on 1 December 2026: copying components in as source, and installing a package. Copy-as-source was chosen and then set aside the same day.

The library is tightly shared inside. Nine drawn controls and seven headless ones sit on four behaviour cores (`control`, `choice`, `press`, `motion`), one set of skin tokens and one surface theme. Copying one knob means copying most of that.

It depends on three things that decide what is possible. Checked against the registries on 1 December 2026:

| Dependency | On npm | Elsewhere | Notes |
| --- | --- | --- | --- |
| `effect` | Yes, 4.1.7 | | We pin 4.1.6. |
| `@opsydyn/foldkit-viz` | Yes, 1.0.1 | | Only its pure `shape/area` and `math/scale` are used. |
| `@effect/ui` | No (404) | A tarball for every commit at `pkg.pr.new/Effect-TS/ui/@effect/ui@<sha>`, including our pinned `9a74c82` | Version `0.0.0`, 436 unreleased changesets, `publishConfig` already set to public with provenance. The repository was pushed to today. It looks close to a first release but has not made one. |
| `@pleat/core`, `@pleat/ui` | No (404) | Nothing on `pkg.pr.new`; no tags or releases | Version `0.2.0`, last commit 30 November. The tarballs we vendor hold TypeScript source only, with no `dist`, so a consumer's bundler must resolve the `@pleat/source` condition or alias the sources as `apps/playground/pleat.ts` does. |

It is published under the `@opsydyn` scope, as `@opsydyn/effect-knobs`, beside `@opsydyn/foldkit-viz`. This repository has no git remote.

## Decision

Ship `effect-knobs` as a single package with `effect`, `@effect/ui`, `@pleat/core` and `@pleat/ui` as peer dependencies, in two stages.

**Stage 1, now: make it a real package, distributed as a tarball.**

- Build to `dist` as JavaScript and declarations, with an `exports` map, a `files` list, a licence and a version. Drop `private`.
- Move `@opsydyn/foldkit-viz` from a peer to an ordinary dependency: a consumer never touches it.
- State the tested peers exactly: the `@effect/ui` commit and the Pleat commit. A range of `*` on a `0.0.0` package promises nothing.
- Prove it outside the workspace: `bun pm pack`, install the tarball into a clean fixture project alongside the peers, and render one drawn control and one headless one there. That fixture is the acceptance test for this ADR.
- Hand it out as that tarball, attached to a release once the repository has a remote. The showcase gains an install page that says how to get the two peers that are not on npm.

**Stage 2, when both peers are on npm: publish.** Replace the pinned commits with version ranges, publish with provenance, and shorten the install page to one command.

The peers are never bundled into the package.

## Alternatives

- **Copy components in as source**, as shadcn/ui does. It suits libraries whose components stand alone. Ours share their cores, so a copy is most of the library, and every fix to a core then has to be copied again by hand. It also does nothing about the two missing peers, which the copied code still imports.
- **Publish to npm today with the peers given as URLs.** `@effect/ui` could point at `pkg.pr.new`, but Pleat has no URL to point at: it lives in a subdirectory of a monorepo, which a git dependency cannot address. A public package whose install steps include "vendor two tarballs and alias their sources" would be published in name only.
- **Bundle the peers into the package** so a consumer installs one thing. Two copies of Effect UI in one page are two runtimes: a `Knob` built by ours would not be a component to theirs. Two copies of Pleat are two stylesheets and two sets of tokens, so a consumer's theme would not reach our controls.
- **Wait, and do nothing until both peers publish.** Costs nothing now, but leaves the package untested as a package. The build, the export map and the source-only Pleat problem would all be found on the day we want to publish.

## Consequences

- Until stage 2, a consumer must do what this workspace does: install `@effect/ui` from a commit tarball, vendor Pleat, and teach their bundler to read Pleat's sources. Stage 1 documents that; it does not remove it.
- The package gains a build step and a second way to be wrong: source that passes here but is exported badly. The fixture project guards that and should run in `bun run check`.
- The workspace keeps importing source, so the playground and showcase stay as fast to work on as they are.
- Effect UI is at `0.0.0` and changing daily. Each time the pinned commit moves, the library has to be re-verified against it, and so does every consumer. Stage 2 does not end that; a first Effect UI release with a version range does.
- Our skins are original, so the package can be MIT. The Rare UI licence limit recorded in the design principles concerns what we may port, and nothing was ported.

## Follow-ups and review

- Owner of this decision: Alan. Stage 1 can start as soon as this is accepted.
- Ask Pleat's maintainers whether an npm release with a built `dist` is planned. Their answer sets the date of stage 2 more than anything we do.
- Review when either `npm view @effect/ui` or `npm view @pleat/core` stops returning 404, or when Effect UI's snapshot changes a part of the API the controls use (`Html.component`, `parts`, `Mount.makeStream`, `HtmlSubscription`).
