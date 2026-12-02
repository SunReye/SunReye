// What a stored scene has that a host labels (ADR 35 *Labels*): each string at the middle of its
// modules, each equipment object and car place at the anchor the engine gives its label. The
// document is read once; a host places its chips by these, and a camera's projection of them.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine, called in place. */
import type { Derived, Element, EquipmentKind, Engine, Id } from "@sunreye/scene";
import type { Vec3 } from "./camera.ts";

export interface SceneObject {
  readonly id: Id;
  /** A string; an equipment object, the grid's included; a car place. */
  readonly kind: "string" | "equipment" | "car";
  /** Of an equipment object. */
  readonly equipment?: EquipmentKind;
  /** The device it is of: a string's is its inverter's; none for the grid object. */
  readonly device?: number;
  /** Where its label hangs. */
  readonly at: Vec3;
}

/** The scene's objects, and the corners of the box round what is drawn of it. */
export interface SceneObjects {
  readonly objects: readonly SceneObject[];
  readonly house: readonly Vec3[];
}

const EQUIPMENT: ReadonlySet<string> = new Set(["inverter", "battery", "meter", "wallbox", "grid"]);

/** The middle of the modules of `ids` as `engine` reads them: of each, its corner and half its
 * across and up; none where none is placed. */
function middleOf(engine: Pick<Engine, "read">, ids: readonly Id[]): Vec3 | undefined {
  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return undefined;

  const sum: [number, number, number] = [0, 0, 0];
  let placed = 0;

  for (const id of ids) {
    const module = reading.derived.get(id);

    if (module?.kind !== "module" || !module.corner || !module.across || !module.up) continue;

    placed += 1;

    for (const axis of [0, 1, 2] as const)
      sum[axis] +=
        (module.corner[axis] ?? 0) + ((module.across[axis] ?? 0) + (module.up[axis] ?? 0)) / 2;
  }

  return placed === 0 ? undefined : [sum[0] / placed, sum[1] / placed, sum[2] / placed];
}

/** `engine`'s strings at their modules' middle. */
function stringsOf(engine: Pick<Engine, "read">, elements: readonly Element[]): SceneObject[] {
  const ids = elements.flatMap(({ id, kind }) => (kind === "string" ? [id] : []));
  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return [];

  return ids.flatMap((id): SceneObject[] => {
    const value = reading.derived.get(id);
    const at = value?.kind === "string" ? middleOf(engine, value.modules) : undefined;

    return value?.kind === "string" && at !== undefined
      ? [{ id, kind: "string", ...(value.device !== undefined && { device: value.device }), at }]
      : [];
  });
}

/** The object `value` makes of element `id`: an equipment object or a car place at its label's
 * anchor; none for another kind, or where its wall is gone. */
function labelled(id: Id, value: Derived | undefined): SceneObject | undefined {
  if (value?.kind === "equipment")
    return value.label === undefined
      ? undefined
      : {
          id,
          kind: "equipment",
          equipment: value.equipment,
          device: value.device,
          at: value.label,
        };

  if (value?.kind === "groundEquipment")
    return {
      id,
      kind: "equipment",
      equipment: value.equipment,
      ...(value.device !== undefined && { device: value.device }),
      at: value.label,
    };

  return value?.kind === "carPlace"
    ? {
        id,
        kind: "car",
        ...(value.place.device !== undefined && { device: value.place.device }),
        at: value.car.label,
      }
    : undefined;
}

/** `engine`'s equipment objects and car places at their labels' anchors; those of a device
 * `plant` lacks left out, where it names the devices. */
function placedOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  plant: ReadonlySet<number> | undefined,
): SceneObject[] {
  const ids = elements.flatMap(({ id, kind }) =>
    kind === "carPlace" || EQUIPMENT.has(kind) ? [id] : [],
  );

  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return [];

  return ids.flatMap((id): SceneObject[] => {
    const object = labelled(id, reading.derived.get(id));

    return object !== undefined &&
      (plant === undefined || object.device === undefined || plant.has(object.device))
      ? [object]
      : [];
  });
}

/** The scene's objects, those of a device `plant` lacks left out where it names the devices: an
 * object of a device the plant lacks is not drawn, nor labelled. */
export function objectsOf(
  engine: Pick<Engine, "elements" | "read">,
  plant: ReadonlySet<number> | undefined,
): readonly SceneObject[] {
  const elements = engine.elements();

  return [...stringsOf(engine, elements), ...placedOf(engine, elements, plant)];
}
