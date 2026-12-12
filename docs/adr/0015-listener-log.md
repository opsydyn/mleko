# A local log for what a listener writes

Accepted as a spike result, 12 December 2026. It answers whether Effect's `EventLog` can keep a listener's stars and playlists on their own device, with no server. It does not wire them into the Player, and it does not decide how they sync.

## Context

Mleko's own Cloudflare server is the product ([ADR 0014](0014-own-server-feasibility.md)), and it still is. This is about a different kind of data. The library belongs to the server: a track exists once the server has stored its file and accepted it. What a listener writes is theirs: stars, playlists, and later the queue and play history. That should work with no network and reach the server afterwards.

`effect/eventlog` is built for that: a journal on the device, typed events, and an optional remote. It ships in the Effect version already pinned here (4.2.1), so it adds no dependency. Every member of it is marked unstable.

## What was built

One module, [listener.ts](../../apps/playground/src/listener.ts), not yet used by the Player:

- Four events: a track's star is set, a playlist is named, a playlist is removed, a track is set in or out of a playlist.
- What is kept, as plain data, with one pure function per event.
- A layer that runs the log over whatever journal it is given, and rebuilds what is kept from that journal before anything is written.

## Findings

**It works with no server.** A write is taken by the journal and applied at once. No remote is configured and nothing is fetched.

**It survives a reload.** In Chrome, five events were written, the page was reloaded, and the same star and playlist came back from IndexedDB. A further write after the reload landed on top of them. This was checked by hand through the dev server, with the layer given `EventJournal.layerIndexedDb`; that one line is not in the module yet, because nothing in the Player uses it, and no test in the gate covers it. The gate's tests show the same rebuild over an in-memory journal opened three times.

**The journal only sees a conflict within one event and one key.** Two writes conflict when they are the same event with the same primary key. So "star" and "unstar" as two events would never be compared. They are one event, `StarSet`, with a flag, keyed by the track. The same goes for a track in a playlist. This shapes every event we add.

**Handlers must be safe to run twice.** The journal may hand a handler an entry again. Each change here leaves the same result applied once or twice, and a property test holds that.

**The log needs an identity even with no remote.** It is a key pair that only a remote uses. Here one is made each time and thrown away.

## Decision

Use `EventLog` for what a listener writes, starting with stars and playlists, on the device first. The library and the audio stay with the server and Alchemy Domain. The two do not overlap: the server decides what tracks exist; the listener's log records what a listener did with them.

## What this did not show

- **No sync.** No remote was configured, so nothing here shows two devices agreeing, or a late write meeting a newer one. The conflict rule above is read from the source, not exercised.
- **No server side.** `EventLog`'s server needs an Effect SQL driver for Durable Object SQLite or D1, and a WebSocket RPC server in a Worker. Neither is installed or tried.
- **Not in the Player.** There is no star button and no playlist panel. Those are effect-knobs components, which is its own piece of work.
- **What a track's id is.** A star names a track by a string. Navidrome and our server give the same recording different ids, so a star made against one means nothing to the other. This is the `MusicSource` question, and it must be settled before real stars are written.
- **Navidrome's own stars.** Navidrome already keeps stars and playlists. Whether the local log mirrors them, or replaces them, is undecided.
- **Playlist order.** A playlist keeps tracks in the order they were added. Moving a track is not modelled.
- **Size and growth.** The journal keeps every event. Compaction exists and was not used. The cost in the page's bundle was not measured.
- **More than one tab.** The journal tells other tabs of a write, but does not run their handlers. What is kept lives in memory here, so a second tab would be stale until reloaded.
- **Upgrades.** The module is unstable and its journal format has changed between releases before. An Effect upgrade must be checked against a journal written by the version before it.

## Consequences

- New listener data is modelled as "one event per thing that can be set, keyed by that thing".
- Encrypted sync is ruled out for this data if our server is to answer OpenSubsonic clients about stars and playlists, because the server could not read it. Sync, when it comes, uses the unencrypted server with our own authorisation.
- The next thing to settle is a track's identity across sources, in the `MusicSource` port. Stars and playlists wait on it.
