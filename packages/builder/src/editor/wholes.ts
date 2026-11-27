// What a Duplicate copies of the selection (ADR 31 *Duplicate*, #936): a part is copied with its
// whole building, unless it stands on a roof face, a dormer, which is copied as a part.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine is a handle, not a value. */
import type { Engine, Id } from "@sunreye/scene";
import type { Picked } from "./filter.ts";

interface Stored {
  readonly scene: { readonly buildings: readonly unknown[] };
}

interface Held {
  readonly parts: readonly unknown[];
}

interface Founded {
  readonly id: unknown;
  readonly standing: { readonly face: unknown };
}

const isStored = (value: unknown): value is Stored =>
  value instanceof Object &&
  "scene" in value &&
  value.scene instanceof Object &&
  "buildings" in value.scene &&
  Array.isArray(value.scene.buildings);

const isHeld = (value: unknown): value is Held =>
  value instanceof Object && "parts" in value && Array.isArray(value.parts);

const isFounded = (value: unknown): value is Founded =>
  value instanceof Object &&
  "id" in value &&
  "standing" in value &&
  value.standing instanceof Object &&
  "face" in value.standing;

/** The ids of the parts the saved document says stand on a roof face. */
function dormersOf(engine: Pick<Engine, "save">): ReadonlySet<unknown> {
  const saved = engine.save();
  const document: unknown = saved instanceof Object ? undefined : JSON.parse(saved);
  const buildings = isStored(document) ? document.scene.buildings : [];
  const parts = buildings.flatMap((building) => (isHeld(building) ? building.parts : []));

  return new Set(parts.flatMap((part) => (isFounded(part) ? [part.id] : [])));
}

/** `selection` as a Duplicate copies it: each part on the ground or at a height by its building,
 * once for all its parts; a part the building is not known of stays itself. */
export function wholesOf(
  engine: Pick<Engine, "save">,
  selection: readonly Picked[],
  buildingOf: (id: Id) => Id | undefined,
): readonly Picked[] {
  const dormers = dormersOf(engine);
  const wholes = new Map<Id, Picked>();

  for (const picked of selection) {
    const own = picked.kind === "part" && !dormers.has(picked.id);
    const building = own ? buildingOf(picked.id) : undefined;
    const whole: Picked = building === undefined ? picked : { id: building, kind: "building" };

    wholes.set(whole.id, whole);
  }

  return [...wholes.values()];
}
