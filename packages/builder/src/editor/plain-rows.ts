// The inspector's rows of what stands on the ground and of the document's module types (ADR 31
// *Lists*, #941), and the count of rows by name they are numbered with.
import type { Element, Id } from "@sunreye/scene";
import { isOnGround, type GROUND, type Kind } from "./filter.ts";
import type { Row, RowName } from "./listing.ts";

/** What stands on the ground in `elements`, each numbered among its kind's: an obstacle by
 * which it is. */
export function grounded(elements: readonly Element[], pickable: readonly Kind[]): readonly Row[] {
  const next = counter();

  return elements.flatMap(({ id, kind, part, obstacle }): Row[] => {
    // A rack field on the ground is of no part: it is listed as the rack field it is.
    if (kind === "rackField" && part === undefined)
      return [row(id, ["groundRackField", kind], next, pickable)];

    if (!isOnGround(kind)) return [];

    const name = kind === "obstacle" ? obstacle : kind;

    return name === undefined ? [] : [row(id, [kind, name], next, pickable)];
  });
}

/** The row of what stands on the ground as `id`, picked as `kind` and called `name`. */
function row(
  id: Id,
  [kind, name]: readonly [(typeof GROUND)[number], RowName],
  next: (name: RowName) => number,
  pickable: readonly Kind[],
): Row {
  return { id, kind, name, number: next(name), depth: 0, pickable: pickable.includes(kind) };
}

/** The document's module types, each by its datasheet's name: none is picked in the scene. */
export function typed(elements: readonly Element[]): readonly Row[] {
  const next = counter();

  return elements.flatMap(({ id, kind, name }): Row[] =>
    kind === "moduleType"
      ? [
          {
            id,
            kind,
            name: kind,
            number: next(kind),
            depth: 0,
            pickable: false,
            ...(name !== undefined && { label: name }),
          },
        ]
      : [],
  );
}

/** Counts rows by name, each from 1. */
export function counter(): (name: RowName) => number {
  const counts = new Map<RowName, number>();

  return (name) => {
    const number = (counts.get(name) ?? 0) + 1;

    counts.set(name, number);

    return number;
  };
}
