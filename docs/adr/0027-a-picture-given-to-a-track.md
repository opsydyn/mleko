# The owner can give a track a picture

Accepted, 16 December 2026, and built the same day. It is not deployed. It follows [ADR 0026](0026-artwork-and-length.md), which keeps the picture a file carries in its own tags and has no other way for a track to get one.

## Context

ADR 0026 was deployed on 15 December 2026 and its first real files imported the next day. The picture and length readers were right on all four: lengths agreed with the system's own reader to a hundredth of a second, and the one release with a picture in its tags shows it in the Player.

The same day showed how rarely a real file carries one. A scan of one label's folders, 145 MP3 files, read each file's tags and looked beside it:

- **2 files have a picture in their tags.** These are the two that show one today.
- **33 files sit in a folder with a loose image,** a scan of the sleeve saved beside the music. Twelve folders are like this. The server never sees that image: an import sends one audio file and nothing else.
- **110 files have no picture anywhere on the disk.**

So a library imported from this collection is a table of empty squares, and no reading of tags will change it. The pictures exist, on the disk or to be found by the owner, and the server has no way to be given them.

What constrains the answer:

- **A track is one stream of events** ([ADR 0014](0014-own-server-feasibility.md)), and no event holds a picture's bytes (ADR 0026).
- **Reading a track's tags again records its picture again** (`POST /tracks/<id>/tags`). A picture given by hand must not be lost to that.
- **There is no album in the model.** A track names its album as a word in its tags, and two albums can share a name.
- **Nothing in this repository imports a folder.** An import today is one request a file, made by hand.

## Decision

**`PUT /tracks/<id>/picture` gives a track a picture.** The body is the picture's bytes. Only the owner may ask.

- **What it is goes by its bytes,** as with a picture in a tag: JPEG, PNG, GIF or WebP, up to 10 MB. Anything else is refused with 400, whatever its `content-type` says.
- **It is kept where a file's own picture is,** at `pictures/<hash>` in the bucket, once for however many tracks have it. Giving twelve tracks of an album the same image stores it once.
- **The track records the hash,** in a new event, `TrackPictureGiven`. Like every event of a track, it holds all that is then recorded of the track, so the list and the summary are written from it as from any other. The same picture given again records nothing.
- **Nothing else changes shape.** The row and the summary already have `picture`, and it now says the given picture where there is one. `GET /pictures/<hash>` sends it as it sends any other. There is no migration, and the Player needs no change.

**A given picture stands until it is taken back.** A track's state says its picture was given. Reading its tags again then leaves the picture alone, and records the rest as before. A picture the file carries is not shown while a given one stands.

**`DELETE /tracks/<id>/picture` takes it back.** The track then shows what its file carries, read again in the same request, or nothing. It records `TrackPictureWithdrawn`, and nothing where no picture was given.

**A picture is cleared by the rule it already is:** with the last track that shows it. This covers the picture a given one replaces, a given one replaced by another, and one taken back.

**Which image to send is the sender's choice.** The server takes one picture for one track. Finding `cover.jpg` beside a file, or choosing between a front and a back, is the work of whatever imports a folder, and that is not decided here.

## Alternatives

- **Write the picture into the file before importing it.** Nothing on the server changes: the tag reader finds it. It rewrites the owner's files, or makes copies that differ from them, so the bytes on the server no longer match the bytes on the disk. It also cannot help a track already imported without importing it again.
- **Send the picture with the file, in one import.** One request and no second route. The import's body is the file as it is, which is what lets the server keep it under its hash. A second part means a multipart body or bytes in a header, and it still gives no way to add or correct a picture afterwards.
- **Give a picture to an album.** One request for twelve tracks. There is no album to give it to, only a word in each track's tags, and making one is a model of its own: what an album is, and which of two with one name is meant. Tracks given the same bytes already share one stored picture.
- **Have the server fetch covers from a public archive.** No work for the owner. It needs an id in a file's tags to look up, and none of the four real files imported so far has one. It also makes the server depend on, and call out to, a service that is not ours.
- **Let a given picture be overwritten when tags are read again.** No new state. The owner's correction then vanishes the first time anything retags the track, which is how tracks imported before ADR 0026 got their lengths.
- **Leave out taking a picture back.** One route fewer. A wrong picture can be replaced by a right one, but a track given a picture by mistake could never again show its file's own, or none.

## Consequences

- **Two events and a field of state.** `TrackPictureGiven` and `TrackPictureWithdrawn` join the track's events, and its state gains whether its picture was given. Events recorded before this still read.
- **Reading tags again has a second case.** It must leave a given picture standing, and must not leave the file's own picture in the bucket with no track showing it.
- **A server deploy, and no order to keep.** The Player asks for nothing new, so either may go out first. Nothing is deployed without asking.
- **A second kind of write by the owner.** Until now the owner wrote audio and nothing else. The door gains a route that takes bytes, with the limit and the reading of type that a tag's picture has.
- **A picture is still sent whole for a thumbnail.** A scan of a sleeve is often larger than a picture kept in a tag. ADR 0026's cost of having no thumbnails grows with every large scan given.
- **This helps 33 of the 145 files from what is on the disk.** For the other 110 it gives the owner a way in, and no picture. Where those come from is the owner's to find.
- **It is of little use by hand.** One request a track is tolerable for a release and not for a collection. Its worth comes with something that imports a folder, which is the next decision.

## What will show it

This was the plan. What was run is under Evidence.

- Stories for a picture given, given again, and replaced; one that stands when tags are read again; one taken back, with the file's own returning; and a track with none given, where taking back records nothing.
- The picture counted by the tracks that show it: given to two tracks, it outlives the first and goes with the second.
- The door: both routes need the owner, and a listener is told they are not theirs.
- The routes check over HTTP: a picture given and read back byte for byte with its type; bytes that are no picture, and bytes over the limit, refused; a track that is not there; the list and the track showing the new hash; and the file's own picture cleared once nothing shows it.

## Evidence

Run on 16 December 2026, on this machine. Nothing was deployed.

- The server's model and both its stores: 101 tests, 7 new. A picture given reaches the event, the state, the summary and the list, and the file's own is then shown by no track. The same given again records nothing, and another replaces it. A given picture stands when the file's tags are read again, with the rest of the tags taken. Taken back, the track shows its file's own, or none, and its tags are its own again. A track given none, a track not there and a listener change nothing. A track removed and imported again is not remembered as given a picture.
- The door: both routes are named, are the owner's, and are nothing under another method or a longer path.
- The routes over HTTP, against the server in workerd: 8 tests, 1 new. A picture given is read back byte for byte as `image/png`, though the request called it audio. Text, audio and a picture of 10 MB and a byte are refused with 400 and leave the track as it was. The track and the list show the new hash. The file's own picture is gone from the bucket once given over, stays gone when the file is read again, and is back when the given one is taken back. The same bytes given to two tracks are one picture, which outlives the first to give it up and goes with the second. A given picture goes with its track. A listener is refused both routes, and nobody and a stranger are told only that a key is asked for.

## What this did not show

- The deployed server.
- A real cover. Every picture here is a few bytes that open as a PNG. A scan of several megabytes, and what it costs the Player as a thumbnail, is not measured.
- The Player. It was not changed and not run against this: it shows whatever hash the list gives it.
- Two requests for one track at once. A picture given while another is being taken back is settled by the track's own order of events, and which bytes are then left in the bucket was not tried.

## To be reviewed when

- Something imports a folder, which is when the choice of image, and whether one request should carry both, is worth asking again.
- Albums enter the model, which is when a picture may belong to one.
