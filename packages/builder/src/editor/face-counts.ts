// Where some modules lie, counted (ADR 35, #960, #992, #989): the roof faces and railing sides their
// fields lie on, and the rack fields that hold them, each with its number as the Modules level
// lists it.
import type { Element, Engine, Id, RailingSide } from "@sunreye/scene";
import { carriersOf, placeOf, rackFieldsOf } from "./carriers.ts";

/** The place of `element` among its building's elements of its kind, from 1. */
function numberOf(elements: readonly Element[], element: Id): number {
  const one = elements.find(({ id }) => id === element);

  const like = elements.filter(
    ({ kind, building }) => kind === one?.kind && building === one.building,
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

/** The roof faces and railing sides the fields of `modules` lie on, each with how many of them. */
export function facesOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  modules: readonly Id[],
): readonly FaceCount[] {
  const fields = elements.flatMap(({ id, field }) =>
    field !== undefined && modules.includes(id) ? [field] : [],
  );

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

  return [...counts.values()].toSorted((a, b) => a.face - b.face);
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

  const racks = rackFieldsOf(
    engine,
    fields.map((each: Placed) => each.field),
  );

  const plain = fields.flatMap((each: Placed) => (racks.has(each.field) ? [] : [each.id]));

  const racked = [...racks]
    .toSorted((a, b) => a - b)
    .map((rack) => rackCount(elements, fields, rack));

  return [...facesOf(engine, elements, plain), ...racked];
}

/** Rack field `rack` with how many of the `fields` of some modules are its own. */
const rackCount = (
  elements: readonly Element[],
  fields: readonly Placed[],
  rack: Id,
): FaceCount => ({
  face: rack,
  rack: true,
  number: numberOf(elements, rack),
  modules: fields.filter(({ field }) => field === rack).length,
});
