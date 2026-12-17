# What a star names: a track on any source

Accepted, 17 December 2026. A source's lasting id is built; the rest waits on the local log. It settles the question [ADR 0015](0015-listener-log.md) left for stars and playlists, which [ADR 0016](0016-music-source.md) answered in part. The local log itself is deferred; this is what it will record when it comes.

## Context

ADR 0016 gave a track two kinds of name. Its key, `source#id`, is exact and means nothing on another source. It may also carry names that hold anywhere: a MusicBrainz recording id, and the SHA-256 of its file. Carrying a star across sources was left as "a deliberate step", not built.

Looking again at what each part of that key is, and at what the library actually holds, shows the key is weaker than ADR 0016 assumed, and the names that hold anywhere are rarer.

**The source part.**

- Every one of Mleko's own servers calls itself `spike`, so each is the source `mleko:spike`. The server on this machine and the deployed one are one source to the Player.
- A Navidrome is the source `opensubsonic:` and the address as typed. The same server reached at another address, or with a slash at the end, is another source. OpenSubsonic gives a server no id of its own to use instead.

**The id part.**

- On our server, the importer names a track `t-` and the first sixteen hex digits of its file's SHA-256 ([ADR 0028](0028-importing-a-folder.md)). The same file has the same id on every Mleko server. The six tracks on the deployed server predate the importer and have names thought up by hand, such as `carl-cox-spoon`.
- Navidrome, since 0.55.0, gives each track a persistent id built from its tags: by default `musicbrainz_trackid`, or else the album's, the disc number, the track number and the title. Its docs say these ids survive a file being moved or renamed. They change when a tag they are built from is corrected, and when an owner changes the rule. Navidrome's docs do not say outright that the id in its API is this persistent id; its release notes imply it.

**The names that hold anywhere.**

- On the deployed server, 1 track of 6 has a MusicBrainz id. Every one has its file's SHA-256.
- Navidrome gives a MusicBrainz id where the file has one, and no hash of the file at all. Its docs do not say whether that id names the recording or the release's track.
- So between Navidrome and our server, the only name that holds on both is the MusicBrainz id, and most files here have none.

## Decision

**A star names what the listener meant: a recording, as well as it can be told.** When the log records a star or a playlist entry, it records three things, as they were known at that moment:

1. **The key,** `source#id`, as now.
2. **The names that hold anywhere,** as now: the MusicBrainz recording id and the file's SHA-256, where known.
3. **What the track says of itself,** which is new: its artist (the album's artist where there is one), album, disc number, track number and title, trimmed and without regard to case, and its length to the second.

**A recorded track is found again in this order, and stops at the first that answers:**

1. Its key, on the source it was made on.
2. Its SHA-256, on any of Mleko's own servers. A file's bytes are the file.
3. Its MusicBrainz recording id, on any source.
4. What it says of itself. All five words must agree, and the length must be within two seconds. This is offered to the listener as a likely match to confirm, never applied by itself.

A track found by 1 to 3 is the same recording. A track found by 4 may be another master or a radio edit; the listener says.

**A source's id holds for as long as the source does.**

- Each Mleko server makes an id for itself once, when it is first deployed, keeps it, and gives it at its root in place of `spike`. The Player's source is `mleko:` and that id.
- A Navidrome's source is its address with the scheme and host in lower case and no slash at the end. A Navidrome moved to a new address becomes a new source. Its stars are found again by steps 3 and 4, not by its key.

**Our server's ids stay what the importer makes them,** from the file's bytes. Hand-named tracks keep their names. They are found again on another Mleko server by their SHA-256, at step 2.

## Alternatives

- **Keep the key alone.** It is exact and costs nothing. A star made against the Navidrome would mean nothing to our server, and none would survive a Navidrome changing address, or a Navidrome rebuilt after its owner corrected a tag.
- **Make the MusicBrainz id the key.** It is the one name that is meant to hold everywhere. One file in six here has it. Most stars would have no key.
- **Fingerprint the audio** (Chromaprint and AcoustID). It finds the same recording however the file was encoded or tagged. It needs every file decoded and fingerprinted on every source, and Navidrome sends no fingerprint. It is the stronger form of step 4, and worth reconsidering if step 4 asks the listener too often.
- **Keep one registry of recordings on our server,** and have every source's track point into it. That makes our server the owner of the listener's identity for music held elsewhere, and it does not work with no network, which is what the log is for.

## Consequences

- A star is larger than before: up to three names and five words, not one key. The log keeps every event, so this grows with every star.
- A source's track gains the album's artist, the disc number and the track number; today it carries title, artist, album and length. Navidrome sends all three. Our server reads them ([ADR 0029](0029-albums-and-artists.md)) and must add them to what it lists of a track.
- Our server's root changes what it says of itself, from `spike` to its own id. That changes every key the Player has made against it, though no key has been stored anywhere yet. It should be done before stars are, not after.
- Navidrome's ids are trusted as far as its docs say they hold. A Navidrome whose owner changes `PID.Track` reassigns them. Steps 3 and 4 still find the tracks again.
- Step 4 can be wrong both ways. Two recordings tagged the same are offered as one, and one recording tagged differently on two sources is not found. Only half the files here have a track number, so for many the five words are four.
- Nothing here crosses into Navidrome's own stars. Whether the log mirrors them is still ADR 0015's open question.

## A source's id, built

- **Our server makes its id once,** in [`0008_server.sql`](../../infra/server/migrations/0008_server.sql): `srv-` and 32 hex digits from SQLite's `randomblob`, in a table of one row. A migration runs once on a database, so the id is never made again. A server whose database is destroyed is a new server, as its library is.
- **The root gives it** in place of `spike`. [`server-id.ts`](../../infra/server/src/server-id.ts) reads it as a `ServerId`, a branded string that must have that form. A database that gives anything else fails the request, and is not taken for this server.
- **The Player's `SourceId`** in [music-source.ts](../../apps/playground/src/music-source.ts) is a branded string too. Only the two adapters make one, so a key cannot be made from any other string. The Mleko adapter makes it from the server's id, and takes any id an older server gives, `spike` included. The OpenSubsonic adapter makes it from the address, normalised.
- **Shown by:**
  - the routes check, which starts the server on a database of its own and finds an id of the right form, the same on a second ask;
  - unit tests of the form `ServerId` takes and refuses;
  - unit tests of one Navidrome typed three ways being one source, and a scheme or a path kept apart;
  - the Mleko adapter's test, where a track's key carries the server's id.
- **On the deployed server,** deployed on 17 December, the root gave the same `srv-` id on five asks in a row. The first ask, made as the deploy finished, was still answered by the Worker before it, with `spike`.

## What would show it

- A unit test per step: a star made against one stand-in source is found again on another by each of the four steps, and not by a weaker one when a stronger one answers.
- One track on both the Navidrome and the deployed server, starred on one and found again on the other: by MusicBrainz id where the file has one, and offered by step 4 where it does not.
- The deployed server's root giving an id that is the same after a second deploy.

## To be reviewed when

The local log is built, step 4 is found to ask the listener too often or to offer wrong matches, a third kind of source is added, or Navidrome documents what its API id is.
