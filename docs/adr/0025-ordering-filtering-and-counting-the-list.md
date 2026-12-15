# The list is ordered, filtered and counted by the server

Accepted, 15 December 2026, and built the same day. It is not deployed. It follows [ADR 0017](0017-track-list.md), whose list goes by title only, and [ADR 0018](0018-tags-on-import.md), which gave each row an artist, album, genre and year and wrote down "Sorting beyond title" as not done.

## Context

The Player's library is now a table with a heading to each column ([pull request 18](https://github.com/opsydyn/mleko/pull/18)). Pressing a heading orders the fifty rows the table holds and no others, and the table has to say so: "ordered within this page". It cannot say how many tracks there are until the last page is reached, and it has no way to show only one genre, year or kind of file.

The Player cannot mend this itself. To order a library it would need every row, and the server gives at most 200 a page. Only the server holds them all.

Three things in the server stand in the way:

- `FindTracks` orders by title, and its cursor is a title and an id.
- Nothing counts the rows a search matches.
- The row has no column a list could be ordered by but `sort`, the title in lower case. Year is text as the tags gave it, and the kind of file is known only as a content type.

OpenSubsonic's `search3`, which the Player uses for Navidrome, takes no order and no filter. Whatever is decided here, that source cannot do it.

## Decision

**`GET /tracks` takes an order, filters, and says how many matched.** Every new part is optional, and a request without them is answered as it is today.

| Parameter | Values                                                         | Meaning                                            |
| --------- | -------------------------------------------------------------- | -------------------------------------------------- |
| `sort`    | `title` (as now), `artist`, `album`, `genre`, `year`, `format` | The column the list is ordered by.                 |
| `order`   | `asc` (as now), `desc`                                         | Which way it runs.                                 |
| `genre`   | a genre                                                        | Only tracks of that genre, without regard to case. |
| `year`    | four digits                                                    | Only tracks of that year.                          |
| `format`  | `mp3`, `flac`, and the others the server stores                | Only files of that kind.                           |

The answer gains `total`: the number of tracks the search and filters match, on every page.

**A value the server does not know is refused with 400.** An order quietly ignored would show a list in the wrong order under a heading that says otherwise. An unreadable cursor still starts from the beginning, as ADR 0017 decided.

**Pages still go by place.** The cursor becomes the order it was made under, the last row's value in that column, and its id. A cursor made under one order and sent with another is treated as unreadable.

**A track that says nothing in the column comes last, whichever way the list runs.** This is what the Player's table already does within a page, so a heading behaves the same before and after.

**Ties are broken by title, then id.** Forty tracks of one album are then in a steady order, and no row is given twice or skipped between pages.

**Each column the list is ordered by is kept ready in the row.** A fourth migration adds `artist_sort`, `album_sort` and `genre_sort` (lower case, as `sort` is for the title), `year_number` (the year's first four digits as a number), and `format` (the short name for the content type), each with an index beside the id. The projection writes them, as it writes `sort` and `search` now.

**The count is a query of its own, `CountTracks`,** taking the same text and filters as `FindTracks` and waiting on the same projection. The Worker asks both and answers once. A page of rows and a number are different shapes, and a paged query answers only rows and a cursor.

**The values a filter can take are listed by `GET /facets`:** each genre, year and format in the library with the number of tracks that have it. The Player draws its filters from this and never from the page it holds. It stands beside `/tracks` and not under it, where `/tracks/facets` is already the track whose id is `facets`.

**The Player's port says what a source can do.** `MusicSource` gains what it orders by and filters on, and `search` takes an order and filters. Mleko's server says all of them. OpenSubsonic says none, and for it the table keeps ordering the page it holds and keeps saying so.

**A server that answers `/facets` is one that arranges its list.** The Player asks for them as it connects. A server from before this change answers 404, would pass an order over without a word, and so is asked for none: against it the Player behaves as it does against OpenSubsonic. The Player can then be released before or after the server.

## Alternatives

- **The Player fetches every row and orders them itself.** No server change. It fails as soon as a library is larger than a few pages: forty thousand rows is two hundred requests before the first heading can be pressed. It also leaves the count unknown until the end.
- **Pages by number (`offset`).** Simpler than a cursor under six orders, and it would let the Player jump to any page. Rows are skipped or repeated when a track is imported or removed between pages, and a deep page costs a scan of all before it. The cursor is kept; `total` gives the Player what it needs to say where a page stands.
- **Order in SQL without new columns (`ORDER BY lower(artist)`).** No migration. SQLite's `lower` knows only the ASCII letters, so "Żółta Łódź" would stand differently on the server than in the memory store the stories run against, and no index would serve the order.
- **A search index (FTS5).** It would make the text search fast, which this does not. It answers a different fault and can be added without changing this contract.
- **Return the count inside `FindTracks`.** One query. It needs a paged query to carry something beside its rows, which Alchemy Domain's paged shape does not.

## Consequences

- **A migration and a server deploy.** The deployed database gains five columns and five indexes. Nothing is deployed without asking.
- **Rows already listed are filled in by the migration with SQLite's own `lower`,** which leaves letters outside ASCII as they are. Such a row is ordered slightly wrongly until it is next recorded. The deployed library holds two tracks, both plain; a larger one would need the projection run again over its history.
- **The row and its store grow together.** The same checks run against the SQL and the memory store ([track-store.test.ts](../../infra/server/src/track-store.test.ts)); each order, each filter and the count join them, so the two cannot drift.
- **The count scans.** It is a `COUNT(*)` over the same `LIKE` the search uses, on every page asked for. That is one more scan of a kind ADR 0017 already owned up to, and is the first thing to cache if a large library is slow.
- **One value a filter.** `genre=techno` and not two genres at once. Several values is a later change that this contract leaves room for.
- **Two sources that differ.** The Player's screen will do more against Mleko's server than against Navidrome, and has to say plainly which it is doing.

## Evidence

- Five checks in [track-store.test.ts](../../infra/server/src/track-store.test.ts), each run against the SQL over a real SQLite database and against the memory store: every column both ways with a silent track last and level ones by title; every order paged one, two and three rows at a time giving the same rows as one page; a cursor from another order starting over; each filter alone, together and with a search, with the count; and the facets.
- A story covers an order, a cursor under it, each filter, the count and the facets through the model's queries, for the owner and for a listener.
- The routes check ([ADR 0024](0024-routes-in-the-gate.md)) asks a running server for every order both ways, a second page under one, each filter, six refused values and `/facets`, and the door's tests name the new route and who may ask for it.
- The Player's unit tests cover what is sent to a server that arranges its list and to one that does not.
- Three browser tests in [library-arranged.spec.ts](../../apps/playground/browser/library-arranged.spec.ts) run the Player against a stand-in that orders, filters and counts 130 tracks: the total on every page, a heading ordering the whole library and paging on in that order, and each filter with a search and an order. The OpenSubsonic test still reads "ordered within this page" and shows no filters.

## What this did not show

- **The deployed server.** Nothing is deployed, and the migration has run only against SQLite here and local D1 in the routes check.
- **The Player against the real server by eye.** It was looked at against a stand-in. The real server's answers are what the routes check covers.
- **Orders with tags, over HTTP.** The routes check imports files with no tags, so every order there but title is of level rows. Orders of rows that differ are shown by the store's checks.
- **A large library.** The largest list here is 130 rows.
- **Stale filters.** The Player reads the facets once, as it connects. A track imported after that is not counted in them until it connects again.

## To be reviewed when

- A library is large enough that the count or the `LIKE` is slow.
- A listener wants two genres at once, or to browse by album or artist as things of their own.
