-- Which server this is (docs/adr/0031): an id made once, with the database, and kept for
-- as long as it is. A migration runs once on a database, so the id is never made again;
-- a server whose database is destroyed and made anew is a new server, as its library is.
CREATE TABLE server (
  only INTEGER PRIMARY KEY CHECK (only = 1),
  id TEXT NOT NULL
);
INSERT INTO server (only, id) VALUES (1, 'srv-' || lower(hex(randomblob(16))));
