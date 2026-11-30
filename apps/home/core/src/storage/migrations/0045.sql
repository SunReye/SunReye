-- A string carries its optimizer type by value beside its optimized count (ADR 34, amended
-- 2026-11-30, milestone B): the type of its first optimized module, as the datasheet's JSON. A
-- row stored before, or a string without placed modules, names none: its optimized modules are
-- reckoned with ADR 17's optimizer, 99 % and no limits.
ALTER TABLE layout_string ADD COLUMN optimizer_type TEXT CHECK (json_valid(optimizer_type));
