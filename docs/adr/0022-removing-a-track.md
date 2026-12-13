# The owner can remove a track

Accepted, 13 December 2026, and built the same day. It follows [ADR 0019](0019-who-is-asking.md), which said who may change the library, and [ADR 0020](0020-deploying-the-server.md), whose checks left a track on the deployed server that nothing could take away.

## Context

A track could be imported and described, never removed. The deployed stage holds a 50-byte "Door Check" that is not audio, put there by the checks of the door, and a listener sees it in the library.

Two things make removal more than deleting a row. The model records where a track's bytes are and holds none, so the file is the Worker's to clear. And a file is kept under its content's hash, once, however many tracks have it: the same file imported under two ids is one object in the bucket.

## Decision

**`DELETE /tracks/<id>`, for the owner alone, takes the track out of the library, and its file out of the bucket when no other track has that file.**

- **In the model.** `RemoveTrack` is a command of the track, owner only like every other. It records `TrackRemoved`, and the track is then as if it had never been imported: it has no summary, the list has no row for it, and its id may be imported again, with another file if the owner likes. Removing a track that is not there records nothing.
- **At the door.** The request is named `RemoveTrack` and is the owner's. A listener is answered `403` and nobody else `401`, whether or not the track exists.
- **The file.** After the removal, the Worker asks the model how many tracks have the file, through a query that waits until the list has taken the removal in. Only at none does it delete the object. The count needs the list searched by file, so a migration adds that index.
- **What is answered.** `204` when the track was removed, and `404` when there was no such track, so asking twice is safe.
- **What is read first.** The Worker reads the track's own state, not its summary. The summary can lag an import by a moment, and a track just imported must be removable at once.

## What this does not do

- **A file can be left behind.** The track is removed first and its file second. If the second step fails, the file stays in the bucket with no track that names it. Nothing sweeps such files up yet. The other order would be worse: a track listed with no file to play.
- **An import at the same instant can lose its file.** If the same file is imported under another id while the last track that had it is being removed, the count can miss the new track, and the file is deleted from under it. Importing that track again puts the file back. One owner working by hand will not meet this; a bulk import running beside a bulk removal could.
- **A listener's log is not told.** A star or a playlist entry kept on a listener's machine ([ADR 0015](0015-listener-log.md)) still names the track. The Player finds out when it asks for it.
- **Nothing is kept for undo.** The event log still says the track was once imported, but the file is gone.

## Evidence

- 76 tests of the server pass, 9 of them new or widened. Stories cover removal as seen from the track's state, its summary, the list and the count; removing twice and removing what is not there; a twin track with the same file left alone; an id reused for another file with nothing of the first left on it; and a listener refused. Both track stores, in memory and over SQLite with the server's own migrations, are checked for taking rows out and for counting by file, wildcards in ids and file names included.
- 19 deliberate breakages of the command, the summary, the list, both stores, the count and the door were each caught by a test.
- On the local server, 27 requests were answered as they should be. Nobody, a stranger and a listener were refused and nothing changed. With two tracks on one file, removing the first left the second playing, and removing the second left neither. A track on another file was untouched throughout. A removed id took another file, and was removed again at once. The library ended as it began, and so did the count of files on disk under the local bucket.
- The 60 checks of every other route still pass against the local server.

## On the deployed stage

The same day, the plan for `live_alancurrie` showed two updates, the Worker and the database, and nothing else. It was deployed from this branch, before the branch reached `main`. The 27 removal requests were then answered on the deployed server as they had been locally, and left its library as they found it. "Door Check" was removed by the owner after a listener's key was refused: it reads `404`, has no audio, and a listener's list now holds the one real track, which still plays.

## What this did not show

- **The Worker's handler is not in the gate**, as [ADR 0019](0019-who-is-asking.md) says of all of them. That the file is deleted only at a count of none is shown by the local run, not by a test.
- **The file's deletion was seen from outside**: its track stopped playing and the local bucket's file count returned to where it started. The bucket was not listed.
