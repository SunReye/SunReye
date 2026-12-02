// The inspector's drill-in levels (ADR 35 *Layout*), each by the action that opens it.
export const LEVELS = {
  "level.buildings": "buildings",
  "level.surroundings": "surroundings",
  "level.equipment": "equipment",
  "level.modules": "modules",
  "level.strings": "strings",
  "level.ertrag": "ertrag",
} as const;

export type Drilled = keyof typeof LEVELS;

export type Level = (typeof LEVELS)[Drilled];

/** The filter each level puts in force, by the host's name for it. */
export type Levels = Readonly<Record<Level, string>>;
