-- Whether the stored location is the exact position (ADR 33): only once the admin opts in to the
-- site context. Otherwise it is rounded to 0.01°, as every row stored before.
ALTER TABLE location ADD COLUMN exact INTEGER NOT NULL DEFAULT 0 CHECK (exact IN (0, 1));
