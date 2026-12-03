// What the Buildings list says of a building and what stands on it (ADR 31 *Lists*, #1025): its
// footprint, its openings by wall and along it, and its one part folded into it; and the rows each
// level lists under its buildings.
import type { Element, Engine, Id } from "@sunreye/scene";
import { openingsOf, type Openings } from "./facts.ts";
import { footprintOf } from "./measures.ts";
import type { Kind } from "./filter.ts";
import type { Row, RowName, Under } from "./listing.ts";
import { counter } from "./plain-rows.ts";
import { isRoofKind, pickedAs } from "./roof-kinds.ts";

export type { Fact, Wall } from "./facts.ts";

/** What a filter lets pick of each kind listed: a roof chimney and window are roof items. */
export const PICKED = {
  part: "part",
  face: "face",
  opening: "opening",
  balcony: "balcony",
  roofChimney: pickedAs("roofChimney"),
  roofWindow: pickedAs("roofWindow"),
  existingPv: pickedAs("existingPv"),
  rackField: pickedAs("rackField"),
  moduleField: "moduleField",
} as const satisfies Record<Under, Kind>;

const nameOf = ({ kind, standing, opening }: Element): RowName => {
  if (kind === "face" || kind === "balcony" || kind === "moduleField") return kind;

  if (kind === "opening") return opening ?? "window";

  if (isRoofKind(kind)) return kind;

  return standing instanceof Object && "face" in standing ? "dormer" : "part";
};

/** The roof faces of the building's own parts: a dormer's are its own. */
function roofed(listed: readonly Row[], elements: readonly Element[]): readonly Row[] {
  const dormers = new Set(elements.flatMap((each) => (nameOf(each) === "dormer" ? [each.id] : [])));
  const partOf = new Map(elements.map(({ id, part }) => [id, part]));

  return listed.filter(({ id, kind }) => kind !== "face" || !dormers.has(partOf.get(id) ?? -1));
}

/** How many modules lie in the rack field `field`. */
const modulesIn = (field: Id, elements: readonly Element[]): number =>
  elements.filter((each) => each.kind === "module" && each.field === field).length;

/** The rows of `under` kind of `building`, each numbered among its building's. */
function rowsUnder(
  building: Id,
  under: Under,
  elements: readonly Element[],
  pickable: readonly Kind[],
): Row[] {
  const next = counter();

  return elements.flatMap((element): Row[] =>
    element.kind === under && element.building === building
      ? [
          {
            id: element.id,
            kind: under,
            name: nameOf(element),
            number: next(nameOf(element)),
            depth: 1,
            pickable: pickable.includes(PICKED[under]),
            ...(under === "moduleField" && { fact: { count: modulesIn(element.id, elements) } }),
          },
        ]
      : [],
  );
}

/** Each building in `elements` with its rows of `under` kinds under it; with an `engine`, as the
 * Buildings level lists them. */
export function builtOf(
  under: readonly Under[],
  elements: readonly Element[],
  pickable: readonly Kind[],
  engine?: Pick<Engine, "read">,
): readonly Row[] {
  const next = counter();

  const parted = new Set(
    elements.flatMap(({ kind, building }) => (kind === "part" ? [building] : [])),
  );

  return elements.flatMap(({ id, kind, name: label }): Row[] => {
    if (kind !== "building") return [];

    const name = parted.has(id) ? "building" : "drawing";
    const all = under.flatMap((each) => rowsUnder(id, each, elements, pickable));
    const listed = engine === undefined ? all : roofed(all, elements);

    // The Modules level leaves out a building without a face.
    if (engine === undefined && listed.length === 0) return [];

    const { building, rows } =
      engine === undefined ? { building: {}, rows: listed } : annotated(engine, id, listed);

    return [
      {
        id,
        kind,
        name,
        number: next(name),
        depth: 0,
        pickable: pickable.includes("building"),
        ...(label !== undefined && { label }),
        ...building,
      },
      ...rows,
    ];
  });
}

/** A building's footprint as a fact: none for a drawing. */
function footprintFact(
  engine: Pick<Engine, "read">,
  building: Id,
): { readonly size: readonly [number, number] } | undefined {
  const size = footprintOf(engine, building);

  return size === undefined ? undefined : { size };
}

/** A building's row with what its reading adds, and the rows under it. */
interface Annotated {
  readonly building: Pick<Row, "fact" | "part">;
  readonly rows: readonly Row[];
}

/** Orders openings by wall, then along it. */
const byWall = (a: Openings | undefined, b: Openings | undefined): number =>
  (a?.wall.edge ?? 0) - (b?.wall.edge ?? 0) || (a?.offset ?? 0) - (b?.offset ?? 0);

/** `rows` under `building` with each opening's size and wall, the openings ordered along their
 * walls, and a building of one part shown as the building: the part leaves the rows. */
function annotated(engine: Pick<Engine, "read">, building: Id, rows: readonly Row[]): Annotated {
  const reading = engine.read([building]);
  const found = "refused" in reading ? new Map<Id, Openings>() : openingsOf(reading);
  const parts = rows.filter(({ name }) => name === "part");
  const sole = parts.length === 1 ? parts[0] : undefined;

  const openings = rows
    .filter(({ kind }) => kind === "opening")
    .toSorted((a, b) => byWall(found.get(a.id), found.get(b.id)))
    .map((row): Row => {
      const opening = found.get(row.id);

      return opening === undefined
        ? row
        : Object.assign({}, row, { fact: opening.fact, wall: opening.wall });
    });

  // The sorted openings take the places the openings had.
  const next = openings.values();

  const ordered = rows.flatMap((each) => {
    if (each === sole) return [];

    return each.kind === "opening" ? (next.next().value ?? []) : [each];
  });

  const fact = footprintFact(engine, building);

  return {
    building: { ...(fact !== undefined && { fact }), ...(sole && { part: sole.id }) },
    rows: ordered,
  };
}
