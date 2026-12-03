// Where a click lands (ADR 31 *A click picks the frontmost object*, #1018): in the modes whose
// click selects, the frontmost object struck is picked whatever the level, and the level that
// owns it is where the editor goes. Only bare roof is read by the level.
import type { Hit } from "@sunreye/scene";
import { EQUIPMENT_KINDS, picksItself, type Kind, type Mode, type Picked } from "./filter.ts";
import type { Level } from "./levels.ts";

/** The modes whose click selects: the only ones that pick across levels. A tool mode keeps its
 * click. */
const CROSSING: ReadonlySet<Mode> = new Set(["select", "move", "rotate", "resize", "editShape"]);

/** What the picks are read against: the level in force, `buildings` at a host's root, and
 * whether this mode's click crosses to another. */
export interface Standing {
  readonly level: Level;
  readonly crosses: boolean;
}

/** `Standing` of `mode` on `level`: Ertrag changes level on no click, so it never crosses, nor
 * does a filter no level puts in force, which a host chose by itself. */
export const standingOf = (level: Level | undefined, mode: Mode): Standing => ({
  level: level ?? "buildings",
  crosses: level !== undefined && level !== "ertrag" && CROSSING.has(mode),
});

const EQUIPMENT: ReadonlySet<string> = new Set(EQUIPMENT_KINDS);

const ON_BUILDINGS: ReadonlySet<Kind> = new Set([
  "building",
  "part",
  "edge",
  "point",
  "opening",
  "balcony",
  "roofWindow",
]);

const ON_MODULES: ReadonlySet<Kind> = new Set([
  "face",
  "railing",
  "module",
  "moduleField",
  "rackField",
  "roofItem",
  "existingPv",
]);

const ON_STRINGS: ReadonlySet<Kind> = new Set([
  "optimizer",
  "microInverter",
  "string",
  "acCircuit",
]);

/** The level that owns an object of `kind`, as the level in force sees it: Strings keeps the
 * modules it wires. */
export function ownerOf(kind: Kind, level: Level): Level {
  if (kind === "module" && level === "strings") return "strings";

  if (ON_MODULES.has(kind)) return "modules";

  if (ON_STRINGS.has(kind)) return "strings";

  if (ON_BUILDINGS.has(kind)) return "buildings";

  return EQUIPMENT.has(kind) ? "equipment" : "surroundings";
}

/** What a hit on a module's marker or a balcony's railing side picks where the level owns it. */
function marked(level: Level, hit: Readonly<Hit>): Picked | undefined {
  if (level === "modules" && hit.kind === "balcony" && hit.side !== undefined)
    return { id: hit.id, kind: "railing", side: hit.side };

  if (level !== "strings") return undefined;

  if (hit.optimizer !== undefined) return { id: hit.optimizer, kind: "optimizer" };

  return hit.microInverter === undefined
    ? undefined
    : { id: hit.microInverter, kind: "microInverter" };
}

/** What a hit on a ground rack field's module picks on the levels that draw ground items: the
 * rack field itself. */
function racked(level: Level, hit: Readonly<Hit>): Picked | undefined {
  const on = hit.kind === "module" && hit.field !== undefined && hit.field === hit.building;

  return on && (level === "buildings" || level === "surroundings")
    ? { id: hit.field ?? hit.id, kind: "groundRackField" }
    : undefined;
}

/** The frontmost object a hit struck: an opening, a balcony, a roof item, a module, what stands
 * on the ground or an equipment object itself; a wall its part; bare roof the part on the levels
 * that draw buildings and the roof face on the others. */
export function frontmost(level: Level, hit: Readonly<Hit>): Picked | undefined {
  const picked = marked(level, hit) ?? racked(level, hit);

  if (picked !== undefined) return picked;

  const { kind } = hit;

  if (kind === "wall" || (kind === "face" && (level === "buildings" || level === "surroundings")))
    return { id: hit.part, kind: "part" };

  if (kind === "face") return { id: hit.id, kind: "face" };

  return picksItself(kind) ? { id: hit.id, kind } : undefined;
}
