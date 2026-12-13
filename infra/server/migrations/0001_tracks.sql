-- The list of tracks, which the TrackList projection writes and FindTracks reads.
-- `sort` is the title as it is ordered and matched: trimmed and in lower case.
CREATE TABLE tracks (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  sort TEXT NOT NULL,
  media TEXT NOT NULL,
  content_type TEXT NOT NULL,
  bytes INTEGER NOT NULL
);

CREATE INDEX tracks_by_title ON tracks (sort, id);
