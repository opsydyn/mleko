# Albums and artists are read from the tracks' tags

Accepted, 17 December 2026. All its slices are built: the server's, and the Player's for both kinds of library. Three decisions have waited on it: [ADR 0025](0025-ordering-filtering-and-counting-the-list.md) for browsing by album or artist, [ADR 0027](0027-a-picture-given-to-a-track.md) for a picture that belongs to an album, and [ADR 0028](0028-importing-a-folder.md) for a folder that is one.

## Context

The library knows tracks and nothing else. An album and an artist are words on a track, and the Player can order the list by them and search them. It cannot show an album as a thing: its sleeve, its tracks in their order, who it is by. A listener looks for music by album and by artist before by track.

What the server has to go on is what files say. The collection to hand, 145 MP3 files in 53 folders, says this:

| A file's tag             | Files that have it |
| ------------------------ | ------------------ |
| Album                    | 145                |
| Artist                   | 145                |
| Track number             | 69                 |
| Album artist             | 0                  |
| Disc number, compilation | 0                  |

Every folder's files give one album name, and no name is used by two folders. Five folders are of several artists: compilations, and one record by two people credited apart.

The server reads none of the last three rows today. A track has no number, so an album's tracks could only be listed by title.

Two ways to be wrong pull against each other:

- **Splitting.** An album told apart by name and artist becomes four albums when a compilation's four tracks are by four artists. With no album artist in any of these files, this collection would split five times.
- **Merging.** An album told apart by name alone makes one album of two records called the same by different people.

## Decision

**An album and an artist are read from the tracks, not kept as things of their own.** There is no `Album` aggregate and no command for one. The list of tracks, which the model's projection already keeps in the database, is asked two new questions: its albums, and its artists. Like the list's genres and years, they are what the tracks say, counted.

**Three more tags are read on import, and when tags are read again:** the album's artist, the track's number and the disc's. A track's number is the number before any `/`, so `3/12` is 3.

**An album is its name and its artist.** Its artist is:

1. The tracks' album artist, where they have one.
2. Otherwise the one artist all its tracks have.
3. Otherwise none, and it is shown as by various artists.

So with no album artist, as in every file here, tracks of one album name are one album, and a compilation is not split. Two albums are told apart by name only when an album artist says they are by different people. Names are matched as the list already matches: trimmed, and without regard to case.

**A track with no album is in no album.** It is listed with tracks, and under its artist.

**An album shows:** its name, its artist, its year (the earliest its tracks give), how many tracks and how long they run, and a picture: the picture most of its tracks show, and the first track's where they tie.

**An album's tracks are in order** of disc, then track number, then title. A track with no number comes after those with one.

**An artist is a name a track or an album is by,** as written. `Smith & Selway` is one artist and not two; nothing is split on `&`, `and` or `feat.`. An artist shows how many albums and tracks are theirs.

**Over HTTP, for any actor:**

- `GET /albums`: a page of albums, with `search`, `artist`, `genre` and `year` to narrow it, ordered by name, artist or year, and the count of them all, as `/tracks` has.
- `GET /artists`: a page of artists, with `search`, ordered by name.
- `GET /tracks` takes `album` and `artist` to narrow it, with `albumArtist` where the album has one, and `sort=album` puts an album's tracks in their order.

Nothing has an id of its own. An album is asked for by its name and artist, as it is told apart.

**The Player's port gains albums and artists,** for a source that has them. Our server does; Navidrome has its own, through OpenSubsonic, and the adapter maps to them.

**The work is three slices,** each one mergeable and deployable alone:

1. Read the three tags, keep them with the track, and list them. Tracks already imported gain them when their tags are read again.
2. The two questions and the routes above, in the gate's routes check.
3. The Player's library gains Albums and Artists beside Tracks. Its parts are effect-knobs components, and the screen is designed in that slice, not here.

## Alternatives

- **An `Album` aggregate, with its own events and id.** It gives an album a stable address, and somewhere to keep what an owner decides of it. Nothing is decided of an album yet: no command would be sent to one. It would have to be made and unmade as tracks come and go, by a process that can fail half way, to hold what a query can read off the tracks. It is the right shape once an album can be edited, and this does not prevent it.
- **Tell albums apart by name and track artist.** No two different albums are merged. Every compilation without an album artist is split into one album a track, which in this collection is five records in seventeen pieces.
- **Tell albums apart by the folder they were imported from.** It matches how this collection is kept, exactly. The server does not know a file's folder, a file sent any other way has none, and a library kept as one folder would be one album.
- **Ask MusicBrainz what album a recording is on.** The answer is better than any tag. It is a network call to someone else's service on every import, for files of which few carry a MusicBrainz id.
- **Split an artist's name into the people in it.** A listener looking for one of two collaborators would find the record. `Smith & Selway` is a duo and `Hiroki Esashika And Dj Hal` is two people, and no rule tells those apart.

## Consequences

- **Two albums of one name can be shown as one,** where neither says its album artist: two labels' `Remixes`, two bands' `Greatest Hits`. It is put right in the files' tags, and by reading them again. Nothing in the collection to hand does this.
- **An album has no address that outlasts its name.** Correcting a name's spelling in the tags makes it another album. Nothing may keep a reference to an album; a listener's star or playlist names tracks, as today.
- **Tracks imported before this have no number,** and are listed by title within their album until their tags are read again. That is one request a track today, and six tracks.
- **Half of this collection has no track numbers.** Those albums list by title, which in files named `01 - …` is often the order, and often is not.
- **An album's picture can change as tracks are added,** since it is the most common among them. A picture given to an album, and kept, needs the aggregate this does not make.
- **The list's database gains columns and indexes,** by a migration, as each earlier change to the list did. The count of albums is a count of distinct names, which is a scan; ADR 0025's caution about a large library applies to it too.
- **The event of an import gains three optional fields,** so events recorded before still read.

## What would show it

- Stories of the model: a track's three new tags reaching its state, the view and the list, on import and on reading again.
- Tests of the grouping, with properties: every track with an album name is in exactly one album; an album's track count is the number of tracks that name it; a compilation with no album artist is one album by various artists; two album artists make two albums of one name; and the order of an album's tracks.
- Both stores, memory and D1, pass the same tests, as they do for the list.
- The routes, in the gate's check over HTTP, as each kind of actor.
- The tag reader's tests for the three tags in ID3v2.3, ID3v2.4 and FLAC comments, and over any bytes at all.
- On the deployed server: the six tracks there shown as their albums, after their tags are read again.

## To be reviewed when

- An owner wants to rename an album, give it a picture, or join two. That is when an album is an aggregate.
- Two real albums are shown as one.
- A listener wants to star or share an album, which needs an address that lasts.

## The first slice, built

The three tags are read by both readers: an MP3's `TPE2`, `TRCK` and `TPOS` in ID3v2.2 to 2.4, and the track's number in ID3v1.1, and a FLAC file's `ALBUMARTIST` (or `ALBUM ARTIST`, or `ALBUM_ARTIST`), `TRACKNUMBER` and `DISCNUMBER`. A number is what comes before any `/`; anything else, and a number below one, is left out. They are kept with a track as `albumArtist`, `trackNumber` and `discNumber`, in its events, its state, the view and the list, and a migration gives the list's table a column for each. Nothing groups tracks into albums yet.

What shows it: tests of both readers, in each version, with what is no number left out and over any bytes at all; two stories, of an import and of tags read again, renumbered and then dropped; one store test run against both stores, memory and SQLite with every migration; and the routes check, which imports a tagged MP3 into the server in workerd and reads the three back from the track, the list, and the track's tags read again.

Not shown at the time: the deployed server. It was deployed the same day and its six tracks' tags read again; three have a track number, one an album artist, none a disc number.

## The second slice, built

`GET /albums` and `GET /artists` answer as written above, for any actor, with a page, a cursor and the count of them all. `GET /tracks` takes `album`, `artist` and `albumArtist`, and `sort=album` gives an album's tracks together and in their order. Albums and artists are read by one pure function (`albums.ts`), given the tracks that name an album or an artist from either store, so the two stores cannot group differently. A migration adds the album artist in lower case and each track's place among the albums' tracks, and fills both in for rows already listed.

Three things the decision left open were settled here:

- **A track whose tags name no album artist is not of an album of its name that has one.** Where some of one album's tracks name its album artist and some do not, it is shown as two albums. Joining them would make an album whose tracks no single question of `/tracks` gives back. It is put right in the files' tags.
- **An album with no album artist is asked for with `albumArtist=` and nothing after it,** which asks for the tracks whose tags name none.
- **A track with no disc's number is on the first disc.**

Asking for albums or artists reads every track that names either, and groups them on each request. For the library to hand, of a few hundred tracks, that is nothing. It is what to change first when the library is large: ADR 0025's caution, now for every album and artist request and not only for a count.

What shows it: properties of the grouping over generated tracks (every track with an album in exactly one, each album's count its tracks', each artist's counts what asking for them finds, paging gives each once in every order); examples of a compilation, of two album artists of one name, of an album's year, length and picture, and of the order on an album; store tests of the new filters and the album order against both stores, and of the migration filling old rows as the server would write them; a story of the model's four new queries as tracks come and go, for the owner and a listener; and the routes check, which imports four tagged MP3s into the server in workerd and asks every new route and filter of them.

Not shown at the time: the deployed server. It was deployed the same day, and lists its six tracks as four albums and four artists.

## The third slice, built

The Player's library screen has three interlocking keys beside SOURCE: TRACKS, ALBUMS and ARTISTS. Only a library that answers `/albums` has them; one that does not, such as Navidrome for now or a server from before the second slice, shows tracks alone, as before. The music source's port gains an optional pair of lists, albums and artists, and the Mleko source reads them from `/albums` and `/artists`.

ALBUMS shows the albums as sleeves on a grid (`AlbumGrid`, in effect-knobs), each with its name and who it is by, and beside them the one picked: its sleeve, its artist, its year, tracks and length, and OPEN. An album is opened by OPEN, by pressing it twice, or by Enter on it. An opened album lists its tracks in the table, asked for by its name and album artist and in its own order, under a line that says where it stands and a BACK key. BACK goes to the albums as they were left. Albums are listed by name, artist or year, and filtered by genre and year. ARTISTS lists the artists (`ArtistList`), with their albums and tracks counted. Opening one lists their albums, and BACK goes to the artists. The search searches what the screen lists, and PREV and NEXT page through it.

Settled here:

- **An album opened lists all its tracks,** whatever filters the tracks list has, and from no search. The words searched for came back when BACK is pressed.
- **An album is told apart on the screen by its name and album artist,** as the server tells it apart.

What shows it: unit tests of both components (what they show, picked and opened by pointer and keys, the empty note, and a sleeve's face and cover); and browser tests against a server made for them, which list albums and open one in its own order, open one by nobody with \`albumArtist=\`, order albums by year, list an artist's albums and go back, search what is shown, and show no keys for a library that lists no albums.

Not shown: the Player against the deployed server, and pressing an album twice in a unit test, which the test scene cannot do; the browser tests do it.

## The fourth slice, built

Navidrome's albums and artists are on the screen too, read from its own lists. To reach them, the music source's port changed in two ways:

- **An album and an artist carry the source's own id.** The screen asks for an album's tracks, and an artist's albums, by that id. For one of Mleko's servers an album's id is its name and album artist, and an artist's is their name, so what it is asked is as before. For Navidrome both are its own ids.
- **An album opened is fetched whole, in its own order,** by a new `album(id)` on the port. Mleko's server is asked `/tracks` for the album, in album order, 200 at a time, to the last page. Navidrome is asked `getAlbum`. The table orders it on the page when a heading is pressed, and there is no search within it, so its search box is off.

Navidrome lists its albums by name (`alphabeticalByName`), artist (`alphabeticalByArtist`) or year (`byYear` from 0 to 9999), and by `search3` where something was typed. An artist's albums come from `getArtist`. It filters none of them by genre or year here: its facets are none, so the screen offers no such filter. It does not say how many albums there are. Its artists come all at once from `getArtists`, and are searched and paged in the Player. It counts an artist's albums where it says, never their tracks, so the artists list leaves that cell empty.

What shows it: unit tests of the Navidrome source through the library, which ask for each list in each order, by a search and by an artist, and open an album; a unit test of an artist with no count; and the browser tests of the third slice, now asking an album's tracks as the port does.

Not shown: either source against a running server. Navidrome's albums were not tried against a real Navidrome, and neither source's against the deployed server.
