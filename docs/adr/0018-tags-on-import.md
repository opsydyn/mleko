# A file's tags are read when it is imported

Accepted, 13 December 2026. It follows [ADR 0017](0017-track-list.md), whose list knew a track only by a title someone typed.

## Context

The server recorded a title given with the upload and nothing else. The Player's search box offers "Title, artist or album", and [ADR 0016](0016-music-source.md) wants each track to carry a name that holds on any server, so a star can one day follow a recording from Navidrome to ours. Both are in the file's own tags, which the server was not reading.

The Player already had a reader for an MP3's ID3 tags. It had none for FLAC, and read no MusicBrainz id from either.

## Decision

**The server reads a file's tags as it stores it, and records what they say with the track.** Artist, album, genre, year and the recording's MusicBrainz id join the title in the import's event, the track's state, what a client may read of it, and its row in the list. Each is left out where the tags do not have it.

**A title given with the upload comes first, then the tags' own, then the track's id.**

**One reader serves the Player and the server.** It is in `@widmo/audio`, and the server takes it by a narrow entry, `@widmo/audio/tags`, that brings none of the package's audio code with it:

- [flac-tags.ts](../../packages/audio/src/flac-tags.ts) is new, and reads a FLAC file's Vorbis comments.
- [id3.ts](../../packages/audio/src/id3.ts) now also reads the recording's id from MusicBrainz's own `UFID` frame.
- [tags-in.ts](../../packages/audio/src/tags-in.ts) reads either from a whole file's bytes.

**The MusicBrainz id is the recording's.** That is the id OpenSubsonic gives for a song, so the two sources name a recording the same way. It is taken only where it reads as a UUID.

**A search looks in title, artist and album.** A row holds the three together in lower case, and that is what is matched. A text is looked for within each, never across two. The list is still ordered by title.

**A track's tags can be read again.** `POST /tracks/<id>/tags` reads the track's file from the bucket and records what its tags say now, through a command of its own, `DescribeTrack`. It is for a track imported before tags were read, or before the reader could read them. What it records replaces what was read before, so a tag the file no longer gives is dropped. The title is left alone unless it is still the track's id, since any other title may have been given by hand. Telling it the same again records nothing.

**The cover is not recorded.** The reader finds a picture in an MP3; the server drops it, since an event is no place for a picture's bytes.

## Evidence

- Unit tests cover the FLAC reader against files written as the format document describes: each field, a name written twice, a comment cut short, blocks before the comments, and any bytes at all. They cover the MusicBrainz frame in an MP3, another owner's identifier being passed over, and an MP3's two tags filling one another in.
- Stories cover a tagged import reaching the event, the state, the client's view and the list, and a search by artist and by album.
- On this machine, in workerd, the server imported a FLAC tagged by ffmpeg and an MP3 whose tag I wrote with text in three encodings. Both came back with every field right, including "Żółta Łódź" from UTF-16, "Big Endians" from UTF-16 written high byte first, and "Café Sessions" from one-byte text. Searches for `dairy`, `café` and `łódź` each found the one track.
- The database gained its new columns by a second migration, and the five tracks already in it were still listed and found by title.
- In the Player against that server, typing "dairy" showed "Morning Milk · The Dairy · Pasteur", and loading it showed the title, artist and genre on the deck.

- Stories cover reading tags again: a track imported without them gaining them in its state, the client's view and the list; a title taken from the tags only where it was still the id; a dropped tag; the same tags changing nothing; and a track never imported being refused.
- On the local server, the 32.7 MB FLAC imported before any of this gained its artist, album and year when asked, and could then be found by them. Asking again recorded nothing. Three tracks whose file has no tags were left as they were, and a track that does not exist was answered "Not found".

## What this did not show

- **Every track at once.** Tags are read again one track at a time. A whole library needs a caller to go through the list.
- **A big file, again.** Reading tags again holds the whole file in the Worker's memory, as importing it did, though the tags are at its start.

- **Real libraries.** Two files were imported, one of them tagged by my own script. Tags in the wild are wrong in more ways than these tests know.
- **Other kinds of file.** WAV, Ogg, Opus and M4A are stored and get no tags. A FLAC file's picture is not read.
- **A large file.** The Worker holds a whole upload in memory to hash it and now to read its tags. That limit was there before; this leans on it again.
- **The D1 store had no test in the gate** when this was written. It has since: see [ADR 0017](0017-track-list.md).
- **Sorting beyond title.** There is no list by artist or by album, and no album or artist of its own to browse.
- **Stars across sources.** The server now gives the id a match would go by. Nothing matches yet.

## Consequences

- Loading the reader in a Worker needed two changes to it. Its text decoders are now made when first used, since a Worker may make none while it loads; and UTF-16 written high byte first is turned round and read the other way, since not every runtime reads it directly. The Player's own tests pass on both.
- The import's event has new fields, all of them optional, so events recorded before this still read.
- `@widmo/audio` now has two entries. The server depends on it, and on nothing in it but the tag reader.
