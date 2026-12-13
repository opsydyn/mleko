-- What a file's tags said of a track, and the text a search looks in: its title, artist
-- and album, in lower case. A track listed before this has only its title to search.
ALTER TABLE tracks ADD COLUMN artist TEXT;
ALTER TABLE tracks ADD COLUMN album TEXT;
ALTER TABLE tracks ADD COLUMN genre TEXT;
ALTER TABLE tracks ADD COLUMN year TEXT;
ALTER TABLE tracks ADD COLUMN musicbrainz TEXT;
ALTER TABLE tracks ADD COLUMN search TEXT NOT NULL DEFAULT '';

UPDATE tracks SET search = sort;
