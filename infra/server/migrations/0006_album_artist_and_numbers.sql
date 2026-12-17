-- Who a track's album is by, where its tags say so apart from the track's own artist, and
-- where the track comes on its album: its number on its disc, and the disc's. Rows listed
-- before this have none of them until their tags are read again (docs/adr/0029).
ALTER TABLE tracks ADD COLUMN album_artist TEXT;
ALTER TABLE tracks ADD COLUMN track_number INTEGER;
ALTER TABLE tracks ADD COLUMN disc_number INTEGER;
