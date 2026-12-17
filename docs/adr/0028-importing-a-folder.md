# A folder of music is imported by a command

Accepted, 16 December 2026, and built. It follows [ADR 0027](0027-a-picture-given-to-a-track.md), which let the owner give a track a picture and said it was of little use by hand.

## Context

A track gets onto Mleko's server by one request, made by hand: `PUT /tracks/<id>` with the file as its body. Six tracks are there today, each put there that way.

The first real collection to hand is one label's folders: 145 MP3 files in over fifty folders. Getting it in by hand is 145 requests, each with an id thought up for it, and for the 33 files that sit beside a scan of their sleeve, another 33 to send the scan. Nobody will do that, and nothing in this repository does it for them.

What an importer has to get right:

- **Running it twice must change nothing.** A collection is imported over days, and a run is interrupted. The server already holds: the same id with the same file records nothing, and the same id with another file is refused.
- **The owner's key.** Only the owner may import. A key is never put on a command line, where a shell keeps it ([infra/README.md](../../infra/README.md)).
- **The server holds a whole upload in memory** to hash it and read its tags ([ADR 0018](0018-tags-on-import.md)). How large a file it can take as deployed has not been measured.
- **A given picture stands for good** (ADR 0027). A cover sent for a file that has its own picture would hide the file's own until someone took it back.
- **The list says each track's file.** Every entry of `GET /tracks` carries `media`, the hash of the track's bytes, so what the server already holds can be known before anything is sent.

## Decision

**A command imports a folder.** A new package, `@mleko/import`, with a command run from this repository: it is given a folder and a server's address, and takes the owner's key from the environment, `MLEKO_OWNER_KEY`, and from nowhere else.

**It says what it would do, and does it only when told.** Run plainly, it reads the folder and the server's list and prints a plan: how many files it would import, how many the server already has, which would be given a cover and from where, and which it would pass over and why. Run with `--go`, it does that. An import of a collection is not a thing to start by mistake.

**A track's id is made from its file's bytes:** `t-` and the first sixteen hex digits of the file's SHA-256. The same file is the same track wherever it sits and whatever it is called, so a folder renamed or moved is not imported twice.

**A file the server already has is passed over,** by its hash against the list's `media`, whatever id it has there. The four real tracks imported by hand, under ids made up for them, are not imported again.

**Only what the Player can play is imported:** MP3, FLAC and WAV, by a file's extension, checked against how its bytes begin. Anything else is listed as passed over, but for pictures, and for files and folders whose names begin with a dot, which are not read.

**A file over the size the server takes is passed over and named,** not sent to fail. The limit is 60 MB, from what was measured (see What shows it).

**A title is sent only where the tags have none:** the file's name without its extension. Otherwise the server would call the track by its id.

**A cover is given only to a track whose file has no picture of its own.** The importer reads the file's tags with `@mleko/audio`, the reader the server uses, so the two agree on which files those are. For such a file it looks in the file's own folder:

1. An image named `cover`, `folder` or `front`, in that order, whatever its case.
2. Failing that, the folder's only image, where it has exactly one.
3. Failing that, nothing. A folder of several scans and none named for the front is left for the owner.

A track the server has already, and shows no picture for, is given its folder's cover by the same rule. So an import that stopped between a track and its cover is finished by running it again.

An image is a JPEG, PNG, GIF or WebP of up to 10 MB, as the server will take. The cover is sent with `PUT /tracks/<id>/picture` once the track is in. Tracks of one folder send the same bytes and share one stored picture.

**Three files are in flight at once,** and no more. Each is a whole file in the Worker's memory.

**A file that fails does not stop the rest.** The run ends by saying what it imported, what it passed over, and what failed and why, and exits unsuccessfully if anything failed. Running it again does what is left.

**What decides is kept apart from what sends.** The plan, made from a list of files and the server's list, is a function with no network and no disk in it, and is what the tests are mostly of. A Player that one day takes a dropped folder can use the same plan.

## Alternatives

- **Import from the Player, by dropping a folder on it.** The owner needs no terminal, and it is where the product should end up. It puts the owner's key in a page, holds a long upload in a tab that must stay open, and is a screen to design. The plan is built to be shared so this can follow.
- **A shell script around `curl`.** Nothing to build. It cannot read tags, so it cannot tell which files need a cover or a title, and it would not be tested.
- **Ids from a file's path or its tags.** They read better than a hash. A path changes when a folder is tidied, and tags when they are corrected, and each change would import the file again under a new id. An id is not shown to anyone.
- **Copy files straight into the bucket, and have the server find them.** The fastest way to move bytes, with tools that exist. The server would need to scan a bucket and import what it finds, which is a second way in, and a long job a Worker's limits do not suit.
- **Send every folder's cover, whether or not the file has its own.** One rule fewer. A given picture stands over a file's own, so a poor scan would hide a good embedded picture, for good.
- **Keep the server in step with the folder,** removing what is gone from it. That is a different and more dangerous tool: a wrong path would empty a library. This one only adds.

## Consequences

- **A new package, and the first code here that runs on the owner's own machine** against their own files. It reads files and sends them, and writes nothing to the disk.
- **New tracks have ids nobody would type.** Requests made by hand for a track, such as reading its tags again, take the id from the list.
- **The same bytes are one track.** A file kept in two folders, as a compilation's track may be, is imported once.
- **A file is read twice,** once to plan and once to send, unless its bytes are kept between. For a collection on a local disk that is seconds.
- **The plan is only as fresh as the list it read.** Another import running at the same time could add a file between the plan and the sending. The server's own rules still hold: the second is recorded as the same track, or refused.
- **Most of this collection still gets no cover.** Asked what it would do with the 145 files, the command would give a cover to 16. Twenty images sit in twelve folders; seven of those folders hold two or three scans named as a release names them, such as `…-front-vinyl-2005-oxd.jpg`, and the rule chooses none. The rest show their genre's face in the library until the owner finds them a picture.
- **Nothing is removed, ever.** A track imported by mistake is taken out by hand.

## What shows it

- Unit tests of the plan ([plan.test.ts](../../packages/import/src/plan.test.ts)): a file the server has, by its hash under another id; a file it has not; the same bytes in two folders; a title sent only where the tags have none; the cover chosen by each rule in turn, not chosen for a file with its own picture, and given to a track the server has without one.
- Properties of the plan, over any folder and any server: it is the same however the folder was read; every file is accounted for once and no bytes are sent twice; and a plan made after one was carried out has nothing left to do.
- Tests of the reader on folders written for them ([read.test.ts](../../packages/import/src/read.test.ts)): a file that is not music, one that is not what it is named, one over the limit and one at it, and what tags say of a title and a picture.
- The command run against the server in workerd, in the gate as `import:command` ([import.check.mjs](../../packages/import/import.check.mjs)): asked plainly it sends nothing and does not print the key; told to go it imports three tracks with titles from their names and one cover shared by two, and reports the one the server refuses with a 409 while the rest go in; run again it sends nothing; a cover taken back is given again; and without a key, or with a wrong one, it sends nothing and says why.
- The size limit, measured against the deployed server with files of random bytes, each removed: one file alone of 20, 40, 60, 80 and 100 MB was taken, and 120 MB was refused by Cloudflare with a 413 in under a second; three files of 60 MB sent at once were all taken.
- The command asked what it would do with the real collection, against the deployed server: 145 files of music, 141 to import, 4 the server has already under the ids given them by hand, 16 covers, nothing passed over. Nothing was sent.

## Not shown

- **A real import.** No real file has been sent by the command to the deployed server. That is the owner's to start.
- **Three files over 60 MB at once,** or a FLAC or WAV of any real size. The limit is what was measured, not the most the server can take.
- **A run that is interrupted,** by a closed lid or a dropped network. Running again is shown to send only what is left; a file cut off half way was not tried.
- **A library of more than 200 tracks,** which is when the server's list is read a page at a time.

## To be reviewed when

- An import from the Player is wanted, which is when the key in a page and the upload's design are decided.
- The server streams an upload instead of holding it, which removes the size limit and the three at once.
- Albums enter the model, which is when a folder may be one.
