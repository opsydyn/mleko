-- What the list is ordered and filtered by beside its title: artist, album and genre in
-- lower case as `sort` is for the title, the year as a number, and the kind of file by
-- its short name. The server writes them with each row from here on.
ALTER TABLE tracks ADD COLUMN artist_sort TEXT;
ALTER TABLE tracks ADD COLUMN album_sort TEXT;
ALTER TABLE tracks ADD COLUMN genre_sort TEXT;
ALTER TABLE tracks ADD COLUMN year_number INTEGER;
ALTER TABLE tracks ADD COLUMN format TEXT;

-- Rows listed before this are filled in here. SQLite's `lower` knows only the ASCII
-- letters, so a name with others is put right when its track is next recorded.
UPDATE tracks SET
  artist_sort = lower(trim(artist)),
  album_sort = lower(trim(album)),
  genre_sort = lower(trim(genre)),
  year_number = CASE
    WHEN year GLOB '[0-9][0-9][0-9][0-9]*' THEN CAST(substr(year, 1, 4) AS INTEGER)
  END,
  format = CASE lower(trim(content_type))
    WHEN 'audio/mpeg' THEN 'mp3'
    WHEN 'audio/flac' THEN 'flac'
    WHEN 'audio/x-flac' THEN 'flac'
    WHEN 'audio/wav' THEN 'wav'
    WHEN 'audio/x-wav' THEN 'wav'
    WHEN 'audio/wave' THEN 'wav'
    WHEN 'audio/ogg' THEN 'ogg'
    WHEN 'audio/opus' THEN 'opus'
    WHEN 'audio/mp4' THEN 'm4a'
    WHEN 'audio/x-m4a' THEN 'm4a'
    WHEN 'audio/aac' THEN 'aac'
  END;

-- Each order is by its column, then title, then id.
CREATE INDEX tracks_by_artist ON tracks (artist_sort, sort, id);
CREATE INDEX tracks_by_album ON tracks (album_sort, sort, id);
CREATE INDEX tracks_by_genre ON tracks (genre_sort, sort, id);
CREATE INDEX tracks_by_year ON tracks (year_number, sort, id);
CREATE INDEX tracks_by_format ON tracks (format, sort, id);
