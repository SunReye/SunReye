// What Gebäude zeichnen made, read back from the engine (ADR 31, amended 2026-12-02): the building's
// corners and its eaves as places rounded to the millimetre, and numbers rounded to compare.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, read in place. */
import type { Derived, Engine, Id, Operation } from "@sunreye/scene";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";

/** `value` rounded to a billionth, so a computed number compares with a literal. */
export const rounded = (value: number): number => Math.round(value * 1e9) / 1e9 + 0;

/** A place as `x,z` to the millimetre. */
const placed = (x: number, z: number): string =>
  `${Math.round(x * 1000) / 1000 + 0},${Math.round(z * 1000) / 1000 + 0}`;

const byText = (one: string, other: string): number => one.localeCompare(other);

/** Everything the engine derives of building `building`, by id. */
function derivedOf(engine: Readonly<Engine>, building: Id): ReadonlyMap<Id, Derived> {
  const read = engine.read([building]);

  if ("refused" in read) throw new TypeError(read.refused.code);

  return read.derived;
}

/** The corners of building `building`, as places, sorted. */
export function cornersOf(engine: Readonly<Engine>, building: Id = 1): string[] {
  return [...derivedOf(engine, building).values()]
    .flatMap((value) => (value.kind === "point" ? [placed(value.x, value.z)] : []))
    .toSorted(byText);
}

/** Each roof face of building `building` that rises from an eave: the eave's two ends, sorted,
 * and its pitch rounded. */
export function eavesOf(
  engine: Readonly<Engine>,
  building: Id = 1,
): { readonly eave: string; readonly pitch: number }[] {
  const derived = derivedOf(engine, building);

  const place = (id: Id): string => {
    const point = derived.get(id);

    return point?.kind === "point" ? placed(point.x, point.z) : "";
  };

  return [...derived.values()].flatMap((value) => {
    if (value.kind !== "face" || value.baseEdge === undefined) return [];

    const edge = derived.get(value.baseEdge);

    if (edge?.kind !== "edge") return [];

    const ends = [place(edge.from), place(edge.to)].toSorted(byText);

    return [{ eave: ends.join(" "), pitch: Math.round(value.pitch * 1e6) / 1e6 }];
  });
}

/** The ready roof `operation` places, its numbers rounded; throws for any other operation. */
export function placingOf(operation: Operation | undefined) {
  if (operation?.op !== "placeRoof") throw new TypeError(`${operation?.op} places no roof`);

  const { corner, width, depth, turn = 0 } = operation;

  return {
    ...operation,
    corner: [rounded(corner[0]), rounded(corner[1])],
    width: rounded(width),
    depth: rounded(depth),
    turn: rounded(turn),
  };
}

/** The outline the mode shows, each corner rounded; none drawn, no corners. */
export const outlineOf = (editor: Editor): (readonly [number, number])[] =>
  (editor.view.rectangle?.corners ?? []).map(([x, z]) => [rounded(x), rounded(z)] as const);

/** The value box's fields, each its name and its value rounded. */
export const fieldsOf = (editor: Editor): (readonly [string, number])[] =>
  (editor.view.values?.fields ?? []).map(({ name, value }) => [name, rounded(value)] as const);
