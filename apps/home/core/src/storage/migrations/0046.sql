-- Each rounded location's typical year at quarter hours (ADR 17, ADR 37), made once from the
-- archive and kept: the scene's steps as JSON.
CREATE TABLE typical_year (
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  year TEXT NOT NULL CHECK (json_valid(year)),
  PRIMARY KEY (latitude, longitude)
) STRICT, WITHOUT ROWID;
