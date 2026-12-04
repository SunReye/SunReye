// What a stored scene has that a host labels (ADR 35 *Labels*): each string at the middle of its
// modules, each equipment object and car place at the anchor the engine gives its label. The
// document is read once; a host places its chips by these, and a camera's projection of them.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine, called in place. */
import type { Derived, Element, EquipmentKind, Engine, Id, ModuleValues } from "@sunreye/scene";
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

/** The structural meshes of a building: walls, roofs, chimneys and balconies, never obstacles,
 * fences or ground surfaces. */
const BUILDING_MESHES: ReadonlySet<string> = new Set(["face", "edge", "roofChimney", "balcony"]);

/** The plant's own buildings: those carrying modules or an equipment object of the plant; every
 * building where none carries either. */
function plantBuildings(
  elements: readonly Element[],
  plant: ReadonlySet<number> | undefined,
): ReadonlySet<Id> {
  const all = new Set(elements.flatMap(({ id, kind }) => (kind === "building" ? [id] : [])));

  const equipped = new Set(
    elements.flatMap(({ kind, building, device }) =>
      all.has(building) &&
      (kind === "module" ||
        (EQUIPMENT.has(kind) && (plant === undefined || device === undefined || plant.has(device))))
        ? [building]
        : [],
    ),
  );

  return equipped.size > 0 ? equipped : all;
}

/** Unique rounded 3D vertices from `meshes`, avoiding duplicate projections of shared corners. */
function uniquePoints(meshes: ReadonlyMap<Id, { readonly positions: Float32Array }>): Vec3[] {
  const seen = new Set<string>();
  const points: Vec3[] = [];

  for (const { positions } of meshes.values()) {
    for (let at = 0; at + 2 < positions.length; at += 3) {
      const point: Vec3 = [positions[at] ?? 0, positions[at + 1] ?? 0, positions[at + 2] ?? 0];
      const key = `${Math.round(point[0] * 100)},${Math.round(point[1] * 100)},${Math.round(point[2] * 100)}`;

      if (seen.has(key)) continue;

      seen.add(key);
      points.push(point);
    }
  }

  return points;
}

/** The corners of the plant's own buildings, excluding trees, fences, ground surfaces and
 * unequipped neighbour buildings: chips stack tightly around the house itself. */
export function houseOf(
  engine: Pick<Engine, "elements" | "read">,
  plant?: ReadonlySet<number>,
): readonly Vec3[] {
  const elements = engine.elements();
  const buildings = plantBuildings(elements, plant);

  const ids = elements.flatMap(({ id, kind, building }) =>
    buildings.has(building) && BUILDING_MESHES.has(kind) ? [id] : [],
  );

  const reading = ids.length === 0 ? undefined : engine.read(ids);

  return reading === undefined || "refused" in reading ? [] : uniquePoints(reading.meshes);
}

/** The middle of a panel: its corner and half its across and up; none where it has no place. */
function halved({
  corner,
  across,
  up,
}: Pick<ModuleValues, "corner" | "across" | "up">): Vec3 | null {
  if (!corner || !across || !up) return null;

  const [x, y, z] = corner;

  return [x + (across[0] + up[0]) / 2, y + (across[1] + up[1]) / 2, z + (across[2] + up[2]) / 2];
}

/** The middle of the panel of `module`, as its element reads. */
const centreOf = (module: Derived | undefined): Vec3 | null =>
  module?.kind === "module" ? halved(module) : null;

/** The middle of each placed module of `ids`, as `engine` reads them. */
function centresOf(engine: Pick<Engine, "read">, ids: readonly Id[]): readonly Vec3[] {
  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return [];

  return ids.flatMap((id) => {
    const at = centreOf(reading.derived.get(id));

    return at === null ? [] : [at];
  });
}

/** The mean of `centres`; none where there are none. */
function meanOf(centres: readonly Vec3[]): Vec3 | undefined {
  const mean = (axis: 0 | 1 | 2): number =>
    centres.reduce((sum, centre) => sum + centre[axis], 0) / centres.length;

  return centres.length === 0 ? undefined : [mean(0), mean(1), mean(2)];
}

/** The middle of the modules of `ids` as `engine` reads them; none where none is placed. */
const middleOf = (engine: Pick<Engine, "read">, ids: readonly Id[]): Vec3 | undefined =>
  meanOf(centresOf(engine, ids));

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

/** A wall's equipment object at its label's anchor; none where its wall is gone. */
function onWall(id: Id, value: Extract<Derived, { kind: "equipment" }>): SceneObject | undefined {
  return value.label === undefined
    ? undefined
    : { id, kind: "equipment", equipment: value.equipment, device: value.device, at: value.label };
}

/** The object `value` makes of element `id`: an equipment object or a car place at its label's
 * anchor; none for another kind. */
function labelled(id: Id, value: Derived | undefined): SceneObject | undefined {
  if (value?.kind === "equipment") return onWall(id, value);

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
