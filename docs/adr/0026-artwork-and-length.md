# The server keeps a track's artwork and its length

Proposed, 15 December 2026. Nothing here is built. It follows [ADR 0018](0018-tags-on-import.md), which read a file's tags and dropped its picture, and [ADR 0025](0025-ordering-filtering-and-counting-the-list.md), whose list the Player now shows as a table.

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

**A picture is kept in the bucket under its own content's hash,** as a track's audio is. The Worker reads it from the tags as it stores the file, puts it at `pictures/<hash>`, and records the hash and the picture's type with the track. The bytes never enter an event. Tracks that share a cover, as the tracks of an album do, share one stored picture.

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

- The table gains a small picture at the head of each line and a Time column. The picked track's pane shows the picture large.
- Pictures are asked for only for the page shown, a few at a time, and kept by hash while the page is open.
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
- **Events gain optional fields.** `TrackImported` and `TrackDescribed` gain `picture`, `pictureType` and `seconds`. Events recorded before this still read.
- **The bucket holds two kinds of thing.** Audio at `sha256-…` and pictures at `pictures/sha256-…`. A removal has to count the tracks holding a picture, as it counts those holding a file, which is a second column the store answers for.
- **A big picture is sent whole for a small thumbnail.** Up to 10 MB, once for each hash. Where a library's tracks each carry a different large picture, a page is heavy. This is the known cost of having no thumbnails.
- **The Player holds pictures in memory.** It has to let them go when the page of tracks changes, or a long browse keeps every picture it has seen.
- **WAV, Ogg, Opus and M4A get neither.** The server stores them and has no reader for them, as with their tags.
- **The import reads more of a file it already holds whole.** Walking an MP3's frames is a pass over memory the Worker has. That limit was there before ([ADR 0018](0018-tags-on-import.md)); this leans on it again.

## What will show it

- Unit tests of the length reader against FLAC and MP3 files written as their format documents describe: a header's count, no header and frames walked, variable bitrate, a file cut short, and any bytes at all.
- Unit tests of a FLAC picture: a front cover preferred, one too large passed over, a block cut short.
- Stories for a picture and a length reaching the event, the state, the summary and the list; a retag gaining them; order by length; and a picture counted by the tracks that hold it.
- The routes check for `/pictures/<hash>` as nobody, a stranger, a listener and the owner, its type and its caching, and a picture cleared only with the last track that has it.
- The Player's browser tests: pictures asked for once a hash, the Time column, and the sleeve of a track loaded from Mleko's server.

## To be reviewed when

- Pictures make a page slow, which is when thumbnails or signed addresses are worth their cost.
- A format with no reader is common in a real library.
