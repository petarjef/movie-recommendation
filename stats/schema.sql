-- How many times something happened on one day. The kinds are:
--   visit, unique, letterboxd      the name is empty
--   search, open                   the name is the TMDB number of the movie
--   missing                        the name is what somebody typed and we don't have
--   referrer, country, device      one per visit
CREATE TABLE IF NOT EXISTS counts (
  kind TEXT, day TEXT, name TEXT, n INTEGER NOT NULL,
  PRIMARY KEY (kind, day, name)
) WITHOUT ROWID;

-- Who was already here today. A visitor is a hash that includes the salt of that day, and both are
-- deleted with the first visit of the next day, so nobody can be followed from one day to another.
CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS visitors (day TEXT, visitor TEXT, PRIMARY KEY (day, visitor)) WITHOUT ROWID;

-- Who is logged in to the admin page
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL) WITHOUT ROWID;
