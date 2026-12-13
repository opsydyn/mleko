# The server's routes are checked in the gate

Accepted, 13 December 2026, and built the same day. It closes a gap that [ADR 0019](0019-who-is-asking.md), [ADR 0022](0022-removing-a-track.md) and [ADR 0023](0023-created-means-readable.md) each wrote down: the Worker's handlers were not in the gate.

## Context

The server is tested in three layers. The model has stories, the track stores have their own tests, and the door has tests of what each request is named and who may ask. None of them reaches the Worker's handlers: the code that reads a body, writes the bucket, sends a command and chooses a status.

Those handlers were checked by scripts run by hand against a running server, kept outside the repository. Two faults were found that way and no other: a removal that would have deleted a file another track still had, had it been written wrongly, and an import that answered before its track could be read, which it did. A later change could bring either back and nothing would say so.

## Decision

**`server:routes` starts the server as `bun run dev` does, asks every route over HTTP, and stops it. It is part of `bun run check`, and so of CI.**

- **What it is.** `infra/server/routes.check.mjs`, run by Node's own test runner. It starts `alchemy dev`, which runs the Worker in workerd on the machine, with local Durable Objects, D1 and R2. Nothing is deployed and no account is needed.
- **What it asks.** Every route as nobody and as a stranger; a preflight; a listener's key from issue to revocation, reading everything and changing nothing; twelve imports each read back at once; and removal, with two tracks on one file.
- **A stage and a key of its own.** It runs on the stage `routes_check` with an owner key made for the run, written to a file in the system's temporary folder and deleted after. It never reads `.env`, and the library `bun run dev` keeps is not touched. It can run while that server is running.
- **It cleans up its tracks, not its keys.** Each track it imports carries the run's mark and is removed. The key it issues stays on that stage's ring, revoked, because a revoked key is never forgotten.

## What this does not do

- **It does not see the bucket.** A file that should have been deleted and was not is invisible over HTTP. The opposite fault, a file deleted that another track still had, is seen.
- **It does not test the deployed server.** Cloudflare's own lag between a write and its reads is longer than workerd's on one machine. The fault of ADR 0023 does appear locally, which is why the check catches it, but a timing fault that only Cloudflare shows would pass here.
- **It is not cached well.** Any change under the server's `src` runs it again, about six seconds.

## Evidence

- The check passes: five tests, in under six seconds, leaving no process and no key file behind.
- 16 deliberate breakages of the handlers and the door were made, one at a time. 14 were caught, among them the import that answers too soon, a file deleted from under a second track, a removed track still read, a range answered whole, and a key that may be cached.
- Two were not caught. Letting a listener through the door for a removal changes nothing a caller can see, because the model refuses the command as well and the answer is the same `403`; the door's own test catches that one. Never deleting a file is the limit named above.
- With the ordinary local server running, the check still passed, and that server's 60 route checks passed after it.
- The full gate passes with the new task in it.

## What this did not show

- **It has not run in CI yet.** That workerd starts on the hosted runner under `alchemy dev` with no account is expected and unproven until the first pull request.
