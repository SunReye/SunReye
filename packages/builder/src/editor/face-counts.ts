// Where some modules lie, counted (ADR 35, #960, #992, #989): the roof faces and railing sides their
// fields lie on, and the rack fields that hold them, each with its number as the Modules level
// lists it.
import type { Element, Engine, Id, RailingSide } from "@sunreye/scene";
import { carriersOf, placeOf, rackFieldsOf } from "./carriers.ts";

/** The place of `element` among its building's elements of its kind, from 1; a rack field on the
 * ground, which is of no building, among those on the ground. */
function numberOf(elements: readonly Element[], element: Id): number {
  const one = elements.find(({ id }) => id === element);
  const grounded = one?.kind === "rackField" && one.part === undefined;

  const like = elements.filter(({ kind, building, part }) =>
    grounded
      ? kind === "rackField" && part === undefined
      : kind === one?.kind && building === one?.building,
  );

  return like.findIndex(({ id }) => id === element) + 1;
}

/** A roof face with its number among its building's faces, a balcony with `side` of its railing,
 * or a rack field with its number among its building's, and how many of some modules it holds. */
export interface FaceCount {
  readonly face: Id;
  readonly side?: RailingSide;
  /** Set where it is a rack field, which auto-stringing takes by its own id. */
  readonly rack?: true;
  readonly number: number;
  readonly modules: number;
}

/** The roof faces and railing sides the fields of `modules` lie on, and the rack fields on the
 * ground that hold some, each with how many of them. */
export function facesOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  modules: readonly Id[],
): readonly FaceCount[] {
  const all = elements.flatMap(({ id, field }) =>
    field !== undefined && modules.includes(id) ? [field] : [],
  );

  // A rack field on the ground lies on no face: its modules count under it.
  const racks = rackFieldsOf(engine, all);
  const fields = all.filter((field) => racks.get(field) !== true);
  const counts = new Map<string, FaceCount>();

  for (const { face, side } of carriersOf(engine, fields).map((carrier) => placeOf(carrier))) {
    const key = `${face}${side ?? ""}`;
    const counted = counts.get(key)?.modules ?? 0;

    counts.set(key, {
      face,
      ...(side !== undefined && { side }),
      number: numberOf(elements, face),
      modules: counted + 1,
    });
  }

  const grounded: FaceCount[] = [];

  for (const [rack, ground] of racks) if (ground) grounded.push(rackCount(elements, all, rack));

  grounded.sort((a, b) => a.face - b.face);

  return [...[...counts.values()].toSorted((a, b) => a.face - b.face), ...grounded];
}

/** A module and the field that holds it. */
type Placed = Readonly<{ id: Id; field: Id }>;

/** What auto-stringing takes for the unwired `modules`, each with how many it holds: the roof faces
 * and railing sides their module fields lie on, and the rack fields that hold the rest, a rack
 * field by its own id. */
export function autoTargetsOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  modules: readonly Id[],
): readonly FaceCount[] {
  const fields = elements.flatMap(({ id, field }) =>
    field !== undefined && modules.includes(id) ? [{ id, field }] : [],
  );

  const owners = fields.map((each: Placed) => each.field);
  const racks = rackFieldsOf(engine, owners);

  const plain = fields.flatMap((each: Placed) => (racks.has(each.field) ? [] : [each.id]));

  const racked = [...racks.keys()]
    .toSorted((a, b) => a - b)
    .map((rack) => rackCount(elements, owners, rack));

  return [...facesOf(engine, elements, plain), ...racked];
}

/** Rack field `rack` with how many of the `fields` of some modules are its own. */
const rackCount = (elements: readonly Element[], fields: readonly Id[], rack: Id): FaceCount => ({
  face: rack,
  rack: true,
  number: numberOf(elements, rack),
  modules: fields.filter((field) => field === rack).length,
});
