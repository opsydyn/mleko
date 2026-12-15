-- A track's picture, by the hash the bucket keeps it under, and how long its file runs,
-- in seconds. Rows listed before this have neither until their tags are read again.
ALTER TABLE tracks ADD COLUMN picture TEXT;
ALTER TABLE tracks ADD COLUMN seconds REAL;

-- The order by length, as every order: its column, then title, then id.
CREATE INDEX tracks_by_length ON tracks (seconds, sort, id);
-- A picture is cleared with the last track that has it, which asks how many have it.
CREATE INDEX tracks_by_picture ON tracks (picture);
