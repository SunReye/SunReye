-- A string carries its module type by value (ADR 34, amended 2026-11-30, spec #910 review): the
-- datasheet its forecast needs, so a document's types stay out of the admin's library. Each
-- stored row keeps its type, copied from the library row it named, and still names that row;
-- a row the document derives names none. SQLite drops neither a NOT NULL nor a reference in
-- place, so the table is rebuilt with every row. A row naming no library row would leave a
-- datasheet column null and fail the migration, keeping the file as it was.
CREATE TABLE layout_string_by_value (
  layout INTEGER NOT NULL REFERENCES layout (id),
  string INTEGER NOT NULL REFERENCES pv_string (id),
  name TEXT NOT NULL,
  module_type INTEGER REFERENCES module_type (id),
  module_name TEXT NOT NULL,
  pmax REAL NOT NULL,
  vmp REAL NOT NULL,
  imp REAL NOT NULL,
  voc REAL NOT NULL,
  isc REAL NOT NULL,
  power_coefficient REAL NOT NULL,
  voltage_coefficient REAL NOT NULL,
  current_coefficient REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  bypass_diodes INTEGER NOT NULL,
  device INTEGER NOT NULL,
  input INTEGER NOT NULL,
  modules INTEGER NOT NULL,
  optimized INTEGER NOT NULL,
  tilt REAL NOT NULL,
  azimuth REAL NOT NULL,
  loss REAL NOT NULL,
  PRIMARY KEY (layout, string)
) STRICT, WITHOUT ROWID;

INSERT INTO layout_string_by_value
SELECT s.layout, s.string, s.name, s.module_type, m.name, m.pmax, m.vmp, m.imp, m.voc, m.isc,
  m.power_coefficient, m.voltage_coefficient, m.current_coefficient, m.width, m.height,
  m.bypass_diodes, s.device, s.input, s.modules, s.optimized, s.tilt, s.azimuth, s.loss
FROM layout_string AS s
LEFT JOIN module_type AS m ON m.id = s.module_type;

DROP TABLE layout_string;

ALTER TABLE layout_string_by_value RENAME TO layout_string;
