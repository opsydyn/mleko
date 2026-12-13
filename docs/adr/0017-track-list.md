# A list of tracks, kept in a database and asked through the model

Accepted, 12 December 2026. It is the first piece of the server proper, after the feasibility spike of [ADR 0014](0014-own-server-feasibility.md), and gives the Player's port ([ADR 0016](0016-music-source.md)) a real search on Mleko's own server.

## Context

The server knew a track only by its id. A player had to be told that id, so the Player's adapter took whatever was typed in the search box as one. A library needs a list that can be browsed and searched.

In Alchemy Domain each track is its own Durable Object, and no object holds them all. A question across tracks has to be answered from a store that is written as tracks are imported.

## Decision

**The model keeps a list of tracks in a store, and answers searches from it.** All of it is in [library.ts](../../infra/server/src/library.ts):

- A projection, `TrackList`, writes one row for each track imported.
- A port, `TrackStore`, is where the rows are kept. The server gives it a D1 database ([track-store-d1.ts](../../infra/server/src/track-store-d1.ts)); a story gives it memory.
- A query, `FindTracks`, gives the tracks whose title holds a text, in order of title, a page at a time. An empty text lists every track.

**The Worker asks the model, and does not read the database itself.** `GET /tracks?search=<text>` calls `FindTracks` in process. Alchemy Domain's guidance is that a store a projection writes is served only through a query, so that waiting for a write and, later, checking the caller, happen in one place.

**Titles are matched and ordered without regard to case.** Each row holds its title trimmed and in lower case beside the title itself, and that column is what is searched and sorted. A text's own `%` and `_` are matched as plain characters.

**Pages go by place, not by count.** A page's cursor is the title and id of its last row, and the next page is the rows after that place. A cursor that cannot be read starts from the beginning.

**The Player searches the list.** The Mleko adapter sends what is typed to `/tracks` and shows the first page.

## Evidence

- Stories in the gate cover the list in order, a search that ignores case and surrounding space, a search that finds nothing, a second page, an unreadable cursor, and a track imported twice keeping one row. They run the real projection and query against the memory store.
- A unit test covers the search pattern, including a text with wildcards in it.
- On this machine, in workerd with a local D1 database, the Worker listed four tracks by title, found three for `TONE`, gave one row and then the next for `take=1`, and found only "100% tone" for `%`.
- Two of those four tracks were imported before the list existed. They appeared in it without being imported again: the projection was run over the history already recorded.
- In the Player against that server, typing "tone" showed three tracks by title.
- The Player's unit tests and its ranged-start browser tests pass against stand-ins that answer `/tracks` as the server does.

## What this did not show

- **The D1 store had no test in the gate.** Its SQL was run by hand against a local database, as above, while the gate tested only the memory store. Since then [track-store.test.ts](../../infra/server/src/track-store.test.ts) runs one set of checks against both: the server's SQL over a real SQLite database made by the migration files, and the memory store. Six deliberate breaks to the SQL each failed it. It is SQLite as Node has it and not D1 itself, and titles outside the common alphabets could still order differently between the two.
- **Only titles.** A track had no artist, album or year, so the search box's "Title, artist or album" was more than our server could do. [ADR 0018](0018-tags-on-import.md) has since added them.
- **Only the first page reaches the Player.** The adapter asks for one page of fifty and never the next.
- **A list just behind an import.** The first list asked for straight after two imports did not have them; one asked for a few seconds later did. The query can wait for a given import, and nothing passes it the receipt to wait for.
- **A deployed database.** Nothing was deployed. The migration has run only against local D1.
- **Who is asking.** There is still no login, and the list is open to anyone who can reach the server.
- **A large library.** A search is a scan of every row for the text. Four rows say nothing of forty thousand.

## Consequences

- The server now needs a D1 database as well as the bucket and the Durable Objects. Deploying it would create one. It still has no deploy script, and is not deployed without asking.
- The table's shape is set by a file in `infra/server/migrations`. A change to it is a new file there, never an edit to one that has run.
- Artist, album and the rest join the row when the import reads a file's tags, which is the next thing the list is waiting on.
