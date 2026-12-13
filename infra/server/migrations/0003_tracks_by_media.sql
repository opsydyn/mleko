-- A file is kept once however many tracks have it. Before a removed track's file is
-- cleared away, the server counts the tracks that still have it.
CREATE INDEX tracks_by_media ON tracks (media);
