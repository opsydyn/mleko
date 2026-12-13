# Deploys return through the local wrapper

Superseded, 13 December 2026, the day it was accepted and built. While its pull request was open, `main` settled the same question another way (`f2900fd`), and that is what stands. Nothing was ever deployed through what this ADR built, and none of its code remains. It is kept as the record of the option that was not taken.

## What stands instead

A push to `main` deploys the affected sites from CI, through a `production` environment that holds the Cloudflare credentials: option B below, with more care than this ADR gave it credit for. It records each deploy as a GitHub deployment, which is the baseline this ADR wanted, and checks the live homepage against the build. The local wrapper publishes only with `--stage prod --publish` and the pinned profile, and refuses every other flag, which is stricter than the three flags allowed here. Any other stage is a preview. [`infra/README.md`](../../infra/README.md) describes it.

What this ADR feared in option B still deserves a reader's eye: hosted CI cannot run the hardware WebGPU suite. `main` answers it with a reviewer's approval on the environment before the Player is released.

## Context

On 13 December, commit `72a0816` made `infra/deploy.ts` a dry run for every stack: it names the stage and stops. The same commit added the change matrix. [`infra/affected.mjs`](../../infra/affected.mjs) works out from a range of commits which checks to run and which sites would need a deploy, and [Mleko CI](../../.github/workflows/ci.yml) runs it on every push to `main` and reports "would deploy" per site. CI holds no Cloudflare credentials. The wrapper was switched off so that nothing could be published while the matrix was being proven.

That leaves no supported way to deploy anything. The Player at mleko.opsydyn.xyz is the build from before the library's key ([ADR 0019](0019-who-is-asking.md)), so it cannot use the server deployed under [ADR 0020](0020-deploying-the-server.md).

[`infra/README.md`](../../infra/README.md) says what must hold before writes are enabled. This is where each stands today:

| Condition                                                                                                           | State                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A known deployed commit for each site, in `LAST_DEPLOYED_MLEKO`, `LAST_DEPLOYED_SHOWCASE` and `LAST_DEPLOYED_PROMO` | Not met. The repository has no variables. Nobody recorded which commit each site was built from, and the sites do not say. |
| A retry verified across consecutive pushes: a site whose deploy failed stays pending on the next push               | A unit test covers it. It has not been seen on GitHub, and cannot be until a baseline exists.                              |
| Hardware WebGPU qualification on a trusted machine before a production approval                                     | Met by the production gate itself, which runs the full local `bun run check`.                                              |
| The selector working on GitHub                                                                                      | The last three pushes to `main` passed. The two before them, and one replay, failed.                                       |

The notes do not say what "enabled" will mean: the wrapper has no switch, and the CI job that reports has no permissions.

## Options

**A. The wrapper deploys again, and CI stays a reporter.** A person deploys from a trusted machine, as before the matrix. CI tells them which sites are waiting.

**B. CI deploys.** The reporting job gains Cloudflare credentials and runs Alchemy. This is the least work per deploy. It puts an account token in GitHub, lets a push to `main` publish, and cannot run the hardware WebGPU suite, which the notes say must pass before production.

**C. Stay as it is** until the matrix has more history. Nothing can be published meanwhile, a fix included.

## Decision

**Option A. `bun run deploy` deploys again, for the stage the wrapper chose, and passes Alchemy only the flags it knows. CI keeps reporting and holds no credentials.**

1. **The wrapper calls Alchemy again.** After choosing the stage, and for `prod` after the gate, it runs `alchemy deploy --stage <stage>`. This is the line `72a0816` removed.
2. **Only known flags pass.** `72a0816` also said the wrapper must not forward arbitrary provider flags, and that stays. The wrapper passes `--profile <name>`, `--env-file <path>` and `--yes`, and refuses anything else by name. `--adopt` is refused with its own message.
3. **A rehearsal is asked for, not the default.** `bun run deploy --dry-run` does what the wrapper does today, the production gate included.
4. **A production deploy ends by naming its baseline.** When Alchemy succeeds for `prod`, the wrapper prints the commit it deployed and the one command that records it, for example `gh variable set LAST_DEPLOYED_MLEKO --body <sha>`. The person runs it. The wrapper never writes to GitHub, and prints nothing when the deploy fails, so a failed deploy leaves its baseline where it was, as the notes require.
5. **The first deploy of each site is its baseline.** The notes ask for baselines before writes. No commit can honestly be named for what is in production now, so this ADR departs from them: each site's first deploy through the restored wrapper, from a clean `main` that passed the gate, sets its baseline. Until then CI falls back to the range of each push, as it does today.
6. **The retry is then shown once on GitHub.** With a baseline set to an older commit, a push that changes only documentation must still report that site as pending. That is the condition the notes name, seen on the real workflow.
7. **CI does not change.** It reports candidates, runs the hosted checks and holds no credentials. Option B stays open for later and is not ruled out by this.

## What this leaves out

- **The server is not in the matrix.** The selector knows three sites. `infra/server` deploys through the same wrapper, but no push reports it as pending and it has no `LAST_DEPLOYED` baseline. Adding it is its own change, since it has data and a secret and the sites have neither.
- **Recording a baseline is by hand.** A deploy that succeeds and is not recorded makes CI report that site as pending for longer than it is. That errs toward a deploy nobody needed, never toward one that was missed.
- **The remote cache.** The notes defer it and nothing here depends on it.
- **Two ADRs are numbered 0014** since `main` and the server's branch met. That wants fixing and is not part of this.

## Stop conditions

Return the wrapper to a dry run, and say why in this ADR, if either holds:

- CI reports no site pending for a change that a deploy then shows did change one.
- The wrapper passes a flag to Alchemy that is not one of the three named above.

## What was built

`infra/deploy.ts` reads the whole command line before anything runs. `passFlags` turns what is left after `--stage` into what Alchemy is handed, or a refusal that names the word it would not pass. `baselineCommand` gives the command that records a production deploy, for the three sites only. The wrapper reads the commit before it calls Alchemy and prints that command only when Alchemy succeeds. A bad flag is refused before the production gate starts its checks.

## Evidence

- 20 tests of the wrapper pass, 8 of them new. They cover each flag in both spellings, `--dry-run` kept from Alchemy, `--adopt` refused however spelt, six unknown words each named in its refusal, six ways of leaving a value out, and a property over arbitrary command lines that nothing but the three flags and their values is ever passed.
- 19 deliberate breakages of the flag reading and the baseline were tried. 18 were caught by a test. The other cannot change behaviour: it adds `--adopt` to the flags that take a value, where the refusal above it has already answered.
- By hand, from `infra/mleko` and `infra/server`: `--dry-run` named `live_alancurrie` and stopped, and `--adopt`, `--force` and a `--stage` with no name were each refused. None of these calls Cloudflare.

## What this did not show

- **No deploy has gone through the restored wrapper.** The line that calls Alchemy, and the printing of the baseline after it, are not under test: they start a process. The first deploy will show them.
- **The retry on GitHub** waits for the first baseline, as decided above.

## The decision that was needed

Whether to build option A as described. It was. Two details could have been chosen differently without changing the rest: whether a rehearsal should stay the default and a deploy be asked for with a flag, and whether the first deploys should wait for baselines found some other way.
