-- What albums are told apart and ordered by (docs/adr/0029): the album artist in lower
-- case, as the other names are, and each track's place among the albums' tracks, which
-- `album_place` in albums.ts says. The server writes them with each row from here on.
ALTER TABLE tracks ADD COLUMN album_artist_sort TEXT;
ALTER TABLE tracks ADD COLUMN album_place TEXT;

-- Rows listed before this are filled in here. SQLite's `lower` knows only the ASCII
-- letters, so a name with others is put right when its track is next recorded.
UPDATE tracks SET album_artist_sort = lower(trim(album_artist));
UPDATE tracks SET album_place = CASE
  WHEN album_sort IS NOT NULL THEN
    album_sort || char(1) || coalesce(album_artist_sort, '') || char(1) ||
    printf('%04d', coalesce(disc_number, 1)) || char(1) ||
    CASE WHEN track_number IS NULL THEN '~~~~' ELSE printf('%04d', track_number) END
END;

-- In order of album, an album's tracks come together and in their order on it.
CREATE INDEX tracks_by_album_place ON tracks (album_place, sort, id);
-- An artist's tracks are theirs or their album's.
CREATE INDEX tracks_by_album_artist ON tracks (album_artist_sort);
