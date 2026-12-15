# The server keeps a track's artwork and its length

Accepted, 15 December 2026, and built the same day. It is not deployed. It follows [ADR 0018](0018-tags-on-import.md), which read a file's tags and dropped its picture, and [ADR 0025](0025-ordering-filtering-and-counting-the-list.md), whose list the Player now shows as a table.

## Context

The Player's library is a table of words. It has no artwork and no column for how long a track runs, because Mleko's own server keeps neither:

- **The picture is dropped.** The tag reader finds the picture in an MP3. The Worker throws it away before recording the track, since an event is no place for a picture's bytes. A FLAC file's picture is not read at all.
- **Nothing reads the length.** No reader in `@mleko/audio` says how long a file runs. A deck learns it by decoding the file, which the server does not do.

Navidrome has both. The Player already fetches its cover for a track put on the deck, and each of its songs says its length. So the gap is in our own server.

Three things constrain how it is closed:

- **Every request to the server carries a key in a header** ([ADR 0019](0019-who-is-asking.md)). An `<img>` cannot send a header, so a picture cannot simply be given an address.
- **A Worker cannot resize a picture** without a paid image service. What is stored is what is sent.
- **A page lists fifty tracks.** Fifty pictures of up to 10 MB each, fetched for thumbnails 32 pixels wide, would be the heaviest thing the Player does.

## Decision

**A picture is kept in the bucket under its own content's hash,** as a track's audio is. The Worker reads it from the tags as it stores the file, puts it at `pictures/<hash>` with its type, and records the hash with the track. The bytes never enter an event. Tracks that share a cover, as the tracks of an album do, share one stored picture.

**`GET /pictures/<hash>` sends it,** to any known actor, and says it may be kept for good: a hash names the same bytes for ever. The Player fetches it with its key, as it fetches everything, and shows it from memory. It asks once for each hash, so a page of one album is one request.

**A track's row and summary gain `picture`,** the hash, and `seconds`, its length. Both are left out where the file gives none.

**The length is read from the file, not decoded.** A new reader in `@mleko/audio`, beside the tag readers:

- FLAC: the sample count and rate in the file's first block, which are exact.
- MP3: the frame count in the `Xing`, `Info` or `VBRI` header where the encoder wrote one. Where it did not, the frames are walked and counted. Their bytes are already in memory, and a header is four bytes.

**The FLAC reader reads the picture.** A FLAC file's `PICTURE` block is read as an MP3's `APIC` frame is, with the same limit of 10 MB and the same preference for a front cover.

**The list can be ordered by length.** `sort=length` joins the orders of ADR 0025, with its own column and index. A track of unknown length is last, as with every order.

**A picture is cleared with the last track that has it,** by the rule a file's audio is cleared by ([ADR 0022](0022-removing-a-track.md)). The same holds when a track's tags are read again and name another picture.

**Tracks already imported get both by having their tags read again.** `POST /tracks/<id>/tags` reads the file from the bucket, and now records its picture and length with the rest.

**In the Player:**

- The table gains a small picture at the head of each line and a Time column. The picked track's pane shows the picture beside its title.
- Pictures are asked for only for the page shown, four at a time, each once. One is kept while the page shown has a track of it, and let go after.
- OpenSubsonic gives the same through what it already has: its cover art by id, asked for small, and each song's `duration`.
- A track put on a deck from Mleko's server shows its cover on the sleeve, which today only Navidrome's do.

## Alternatives

- **Keep the picture inside the event or the row.** No bucket write and no new route. A 10 MB picture in every event of an album's twelve tracks is 120 MB of history for one image, and D1 rows are not for blobs. This is why ADR 0018 dropped it.
- **Serve the picture by track, at `/tracks/<id>/picture`.** It reads naturally. The address then names something that changes when tags are read again, so it cannot be cached for good, and twelve tracks of one album are twelve requests for one picture.
- **A signed address an `<img>` can load.** The browser would fetch, cache and decode pictures itself, lazily, with no code in the Player. It puts a credential in an address, which is logged and shared in ways a header is not, and needs keys to sign with and a clock to expire by. That is a second way in to the server for the sake of thumbnails. It can be revisited if fetching through the Player proves slow.
- **Make thumbnails on the server.** The right answer for weight. A Worker has no image codec; Cloudflare's image service does this, and is a paid dependency this project has not taken. Sharing by hash removes most of the cost for libraries made of albums. The contract leaves room: a `size` on `/pictures/<hash>` can be added without changing what is stored.
- **Estimate an MP3's length from its size and bitrate.** One frame read and a division. It is wrong for any file of variable bitrate without a header, by minutes on a long one, and a length shown in a table and ordered by should be right.
- **Decode the file on the server to measure it.** Exact for any format. A Worker has no audio decoder and a CPU limit that a long file would pass.

## Consequences

- **A fifth migration and a server deploy.** The row gains `picture`, `seconds` and their order's index. Nothing is deployed without asking.
- **The two tracks deployed today have neither** until their tags are read again, which is one request each by the owner.
- **Events gain optional fields.** `TrackImported` and `TrackDescribed` gain `picture` and `seconds`. Events recorded before this still read. A picture's type is kept with the picture in the bucket, not in the event: the route that sends it has only its hash to go by.
- **The server goes out before the Player.** A server from before this refuses `sort=length`, so a Player that offers the Time heading must not meet one. The other way round is safe: an older Player asks the newer server for nothing new.
- **The bucket holds two kinds of thing.** Audio at `sha256-…` and pictures at `pictures/sha256-…`. A removal has to count the tracks holding a picture, as it counts those holding a file, which is a second column the store answers for.
- **A big picture is sent whole for a small thumbnail.** Up to 10 MB, once for each hash. Where a library's tracks each carry a different large picture, a page is heavy. This is the known cost of having no thumbnails.
- **The Player holds pictures in memory.** It has to let them go when the page of tracks changes, or a long browse keeps every picture it has seen.
- **WAV, Ogg, Opus and M4A get neither.** The server stores them and has no reader for them, as with their tags.
- **The import reads more of a file it already holds whole.** Walking an MP3's frames is a pass over memory the Worker has. That limit was there before ([ADR 0018](0018-tags-on-import.md)); this leans on it again.

## What will show it

This was the plan. What was run is under Evidence.

- Unit tests of the length reader against FLAC and MP3 files written as their format documents describe: a header's count, no header and frames walked, variable bitrate, a file cut short, and any bytes at all.
- Unit tests of a FLAC picture: a front cover preferred, one too large passed over, a block cut short.
- Stories for a picture and a length reaching the event, the state, the summary and the list; a retag gaining them; order by length; and a picture counted by the tracks that hold it.
- The routes check for `/pictures/<hash>` as nobody, a stranger, a listener and the owner, its type and its caching, and a picture cleared only with the last track that has it.
- The Player's browser tests: pictures asked for once a hash, the Time column, and the sleeve of a track loaded from Mleko's server.

## Evidence

Run on 15 December 2026, on this machine. Nothing was deployed.

- `@mleko/audio`: 180 tests, 12 of them new. The length of FLAC and MP3 files written as their formats describe: a header's count under each of its three names, frames walked, mixed bitrates, a tag and padding before the sound, a file of another kind, and any bytes at all. A FLAC picture: a front cover preferred, one that is no picture, one cut short, and one over 10 MB passed over for a smaller.
- The server's model and both its stores: 94 tests, 7 new. A picture and a length reach the event, the state, the summary and the list; a retag gains and drops them; the list is ordered by length both ways and paged through; a picture is counted by the tracks that have it, against SQLite and memory alike.
- The routes over HTTP, against the server in workerd: 7 tests, 1 new. Three MP3s with tags, pictures and sound are imported. Two share a cover and are given one hash. `/pictures/<hash>` sends the bytes that were in the file, as `image/png`, to the owner and a listener, and 401 to nobody and a stranger. A hash no picture has, an audio file's hash, and a path that climbs out are 404. The shared picture outlives the first of its tracks and goes with the second.
- effect-knobs: 748 tests, 3 new, for the Time column, its order, and the place for a picture.
- The Player: 224 unit tests, 3 new, and 4 browser tests of a library that arranges itself, 1 new: forty-five pictures on a page from two requests, none asked for again on the next page, the order by length asked of the server, and the picked track's picture with the key that loads it in view.
- Looked at by eye at 1280 by 860 against a stand-in server of 130 tracks and four covers.

## What this did not show

- The deployed server. Its two tracks have neither picture nor length until their tags are read again.
- A real library's files. Every file here was written by a test. An MP3 from an encoder that pads oddly, or a FLAC whose first block is not its stream's description, is not covered.
- A page of large pictures. The pictures here are a few hundred bytes. What fifty different pictures of several megabytes cost the Player is not measured.
- The sleeve of a track loaded onto the deck from Mleko's server, in a browser. The source's `cover` is tested; the deck's use of it is the path Navidrome's covers already take.
- A picture left in the bucket by an import whose track was then refused. Nothing clears it, as nothing clears such a file's audio.

## To be reviewed when

- Pictures make a page slow, which is when thumbnails or signed addresses are worth their cost.
- A format with no reader is common in a real library.
