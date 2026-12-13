# How Mleko's own server is deployed

Proposed, 13 December 2026. The path is built and a plan has been read. Nothing is deployed: that is a decision for the account's owner, made on the plan below. It follows [ADR 0019](0019-who-is-asking.md), which was the last thing between the server and a deploy.

## Context

The server ran only on one machine. Its stack kept its state on that machine and had no deploy script, on purpose, because nothing checked who was asking for a track. Now every request needs a key.

A deploy differs from the three sites of [ADR 0010](0010-cloudflare-hosting.md) in two ways. It holds data that a rebuild cannot make again: the files, and the record of what was imported. And it has a secret, the owner's key.

## Decision

**The server deploys as the sites do, with the same wrapper and the same store, and takes its owner's key from a file of its own.**

- **The same commands.** From `infra/server`: `bun run plan`, `bun run deploy`, `bun run destroy`. Deploy goes through `infra/deploy.ts`, so a `prod` stage has the same gate as the sites: a clean `main` whose checks pass. With no stage named it is the deployer's own `live_$USER` stage, at a workers.dev address.
- **State by mode.** `bun run dev` keeps its state on the machine, as before, and needs no account. A deployed stage keeps it in `mleko-state-store` with the sites'. A checkout can then be lost without losing the record of what was created.
- **A key of its own.** `bun run key` writes 256 random bits to `.env.deploy` as `MLEKO_OWNER_KEY`, readable only by its owner, and does nothing if the file is there. Plan, deploy and destroy read that file and not `.env`, so the key that guards a deployed library is never the one a local run uses. Alchemy binds it to the Worker as a secret. Git ignores the file. The key is never in a command line.
- **No key, no deploy.** Without `.env.deploy` the command stops before it reaches Cloudflare. A key shorter than 32 characters deploys but matches nothing, which locks the owner out and lets nobody in.

## What a deploy would create

The plan for `live_alancurrie`, read on 13 December 2026, creates six things and changes nothing that exists:

| Resource                                                                        | What it is                                                                                            |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Server`                                                                        | The Worker, with its Durable Objects for tracks and the ring of keys, and the owner's key as a secret |
| `Media`                                                                         | An R2 bucket for the files                                                                            |
| `Tracks`                                                                        | A D1 database for the list of tracks, with its two migrations                                         |
| `AlchemyDomainMigration`, `Library.DomainBackfill`, `Library.DomainBackfillRun` | The model's own bookkeeping: its Durable Object migration and the first fill of its views             |

Workers, Durable Objects, D1 and R2 each have a free allowance. Past it, R2 charges for what is stored and the others for use. A handful of tracks on a personal stage sits inside the allowances; a real library's files would not, and that cost is R2's storage price for their size.

## What this does not settle

- **Destroy erases what the library knows.** `bun run destroy` removes the Worker, and with it the Durable Objects that hold every import and every key. R2 refuses to delete a bucket that has files in it, so the files survive and the destroy stops there. Nothing yet protects a `prod` stage from it.
- **No production address.** `prod` would deploy at workers.dev like any other stage. A host for it waits until the server is wanted in production.
- **A changed key is a redeploy.** To replace the owner's key, replace the line in `.env.deploy` and deploy again.
- **The limits of [ADR 0019](0019-who-is-asking.md) stand**: no limit on requests or upload size, and the Worker's wiring is checked by hand.

## Evidence

- `bun run plan` reads the stage's state from the shared store and lists the six creations above. It created nothing.
- A plan given a key file that does not exist stops with "not found" before any request to Cloudflare.
- `bun run dev` after the change still used the state on the machine: the 60 checks of every route as nobody, a stranger, a listener and the owner all passed against it.
- A deploy itself is untried.
