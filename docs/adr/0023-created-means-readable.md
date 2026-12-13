# An import is answered once the track can be read

Accepted, 13 December 2026, and built the same day. It follows [ADR 0022](0022-removing-a-track.md), whose removal already waits for the list before it counts.

## Context

A 9.2 MB track was imported to the deployed stage. The server answered `201`, and the very next requests for the track were answered `404`: by its id, by its audio, and it was missing from the list. Seconds later all three were right.

The cause is how the model reads. An import is recorded by the track itself, at once. `GET /tracks/<id>` and the audio are answered from the track's summary, and the list from a projection; both follow the track a moment behind. The server answered as soon as the track had recorded the import, before either had caught up.

An importer that checks its own upload, or a Player that loads what was just added, would be told the track does not exist.

## Decision

**`PUT /tracks/<id>` and `POST /tracks/<id>/tags` answer only once the summary and the list have taken in what was recorded.**

- The Worker passes the command's receipt to a read of the summary and to a query of the list, and each waits for it. This is the model's own way to read your own write, and the same one the removal uses.
- **If a read is still behind after the model's wait**, the request is answered as before, `201` or `200`. The import is recorded, and answering with a failure would say otherwise. The caller is then where every caller was before this change.
- Nothing changes for a listener, and no route or answer changes shape.

## Evidence

- On the local server, 40 tracks were imported and each read at once by id, by audio and in the list, then retagged and removed. With the wait, none was missed. With the wait taken out and the same check run again, all 40 reads by id were answered `404`; so the check sees the fault, and the wait is what removes it.
- The slowest import in those runs took 0.13 seconds with the wait and 0.06 without.
- The 27 removal checks and the 60 checks of every other route still pass locally, and the full gate passes.

## On the deployed stage

The same check was run on `live_alancurrie` on both sides of a deploy from this branch, whose plan showed the Worker as the one update. Before it, over 10 imports, every read by id, every read of the audio and every look in the list missed its track, and 7 of the 10 retags were answered `404`. After it, over 40 imports, nothing was missed. The check removed its own tracks, and the library was left with the two it had.

The slowest import took 1.22 seconds before and 3.40 after. That is one figure from each run, of small files, so it bounds the cost on that day and does not measure it.

## What this did not show

- **The Worker's handler is not in the gate**, as [ADR 0019](0019-who-is-asking.md) says of all of them. The evidence is the local run, and the check that made it is not kept in the repository.
- **The path where a read stays behind** was not made to happen.
