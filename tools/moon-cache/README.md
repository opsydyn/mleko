# Mleko Moon Cache

## Tutorial

Look for **Remote verification tasks** in a protected main push with eligible changes. Only the affected subset of the four tasks listed in [the CI guide](../../infra/README.md#worktrees-and-remote-caching) should appear. A fresh runner with matching inputs can report `cached from remote`. Ordinary local hits and HTTP request counts do not establish a remote task hit.

For experiments, read the **Moon cache pilot** workflow log. Each trial times the three app builds with no remote, a cold upload, a warm local cache and a remote restore in another clone. Expect three remote hits and the same SHA-256 for every output file. The first trial also checks a shared input change, missing credentials and an unreachable cache.

## How to operate production verification

The production stack in [verification.run.ts](verification.run.ts) owns a separate private R2 bucket and Worker. The stack and instance are `mleko-verification`, with stage `production`, seven-day retention and 10% log sampling. Preserve the deploying checkout’s ignored `.alchemy` state. From this directory use `bun install --no-env-file --frozen-lockfile`, then `bun --env-file=.env.production run alchemy plan --config verification.run.ts --profile tech-radar --stage production`. Run the CLI and stack from the same dependency tree.

Use independent random 32-byte hex values for `VERIFICATION_READ_TOKEN` and `VERIFICATION_WRITE_TOKEN` in the ignored mode-0600 `.env.production`. Only the latter is provisioned to GitHub, as `MLEKO_VERIFICATION_WRITER` in the main-only `moon-cache-production` environment. Never reuse pilot credentials. To rotate, disable the writer in GitHub first, update the local values, review the plan, deploy the approved change and verify that the old credential fails before restoring the environment secret.

## How to run the pilot

From this directory, run `bun install --frozen-lockfile`, then `bun run typecheck`. The pinned Git dependency needs its trusted preparation script. Keep the two independent 32-byte hex credentials in the ignored `.env` with mode 0600. Keep the original local Alchemy state on the deploying machine. Review `bun run plan` with the tech-radar profile before any separately approved infrastructure changes.

For one authorised trial use `node --env-file=.env benchmark.mjs` against a reviewed HEAD. This writes to the pilot. For three Linux trials, temporarily set the two environment secrets in the main-only GitHub environment below. Dispatch **Moon cache pilot** on a reviewed main revision and remove the secrets afterwards. Never supply Cloudflare credentials to the benchmark.

For the ten-change replay, install frozen dependencies at the repository root and run `node --env-file=tools/moon-cache/.env tools/moon-cache/benchmark.mjs --replay` there. In the manual workflow select **replay** instead of the three standard trials. The replay times each app separately, seeds the pilot once per app and uses read-only credentials for the changed clones. It compares each restored output manifest with the corresponding seed.

### Compare verification and build strategies

Run `node --test pilot.test.mjs` from this directory without credentials. For an authorised measurement on a reviewed revision, use `node --env-file=.env benchmark.mjs --compare`. Repeat with `--compare --reverse` to publish before the clean baseline and try packaged builds first. Use `--compare --metrics` to diagnose request costs. In GitHub Actions choose **direct**, **reverse** or **diagnostics** under **comparison**, leaving **replay** off.

The direct comparison runs four checks as one group, then each site's ordinary and packaged builds. Each trial uses three separate clones for clean execution, publishing and restoration. Check the exact set of remote hits, then compare every restored file against its writer's SHA-256 manifest. The check group consists of `root:typecheck`, `root:lint`, `effect-knobs:test` and `playground:test`. Browser qualification, registry-dependent checks and deployments stay outside this group.

Diagnostic mode adds a loopback relay with a random credential for each client. The relay accepts only the pilot's cache paths, denies reader PUTs and forwards to the fixed Worker without redirects. Use direct mode for wall-time decisions because the relay changes transport and concurrency.

## Reference

- The stack is `mleko-cache`, stage `pilot`, instance `mleko`. Its private R2 bucket expires objects after seven days. The Worker origin is pinned in [benchmark.mjs](benchmark.mjs).
- The pilot requests 10% Worker log sampling with automatic invocation logs disabled. Count task hits from Moon output. A task can generate many HTTP requests.
- The GitHub environment is `moon-cache-pilot`. It uses `MOON_CACHE_READ_TOKEN` and `MOON_CACHE_WRITE_TOKEN`. Only the simulated CI writer gets the write token. Installers receive neither.
- Timings include Moon invocation and exclude clone, install and manifest comparison. A unique implicit input prevents cross-trial action hits. Identical blobs can already exist in R2.
- The JSON comparison reports elapsed milliseconds. Overhead is publish time less the ordinary clean baseline. Saving is clean time less restore time including unpacking. Break-even is overhead divided by overhead plus saving, reported only when savings are positive and overhead is nonnegative. A null result means restoration saved no time or noise obscured upload cost. A final changed implicit input must invalidate all four checks.
- Diagnostics group requests by verb, artifact kind and status. Arrays show p50, p95 and p99. Sizes are bytes. Wall, storage, Worker and residual times are milliseconds. Storage measures the R2 binding call including streamed input on PUT and only time to headers on GET. Residual is elapsed Worker time outside storage, not CPU time. A missing timing header yields null percentiles.
- Peak is concurrent relay requests. Duplicates count repeated CAS upload paths within a single task group. They do not measure objects already in the bucket. Upload bytes per task second includes execution time. Failures exclude expected 404 misses.

## Explanation

An independent lockfile keeps deployment dependencies out of app build hashes. Separate clones avoid Moon’s shared worktree cache. Only the disposable clones receive HTTP cache settings. Reads verify integrity. The benchmark rejects incomplete restores and checks that the read token cannot write or cross instances.

The experimental `pilot-pack` task copies the app build command and inputs in the temporary clones. It writes one gzip file containing a sorted table of paths and lengths followed by the original bytes. Only regular website assets are supported. The reader rejects traversal, duplicate paths, oversized input and extraction into an existing directory. The pilot caps the archive at 8 MiB and decoded content at 32 MiB. Combining files trades individual blob reuse for fewer requests. Never use the prototype as a deployment artifact.

Use the measured upload cost and hit rate to decide whether remote caching pays off. A fast restore alone does not justify production writes. Main now requires an up-to-date verification check on pull requests. Production app and browser caching remains disabled. Keep the pilot independent of the verification stack.
