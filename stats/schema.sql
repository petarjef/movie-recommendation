-- How often something happened on one day, where one person counts once. The kinds are:
--   visit, unique, letterboxd      the name is empty
--   search, open                   the name is the TMDB number of the movie
--   missing                        the name is what somebody typed and we don't have
--   referrer, country, device      one per visit
CREATE TABLE IF NOT EXISTS counts (
  kind TEXT, day TEXT, name TEXT, n INTEGER NOT NULL,
  PRIMARY KEY (kind, day, name)
) WITHOUT ROWID;

-- What was already counted today, so one person counts once for each movie. Who is a hash of the person
-- and the thing they did, and time is when that was. The hash includes the salt of that day, and both are
-- deleted with the first message of the next day, so nobody can be followed from one day to another.
CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS seen (day TEXT, who TEXT, time INTEGER NOT NULL, PRIMARY KEY (day, who)) WITHOUT ROWID;

-- Who is logged in to the admin page
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL) WITHOUT ROWID;
