// What the Buildings list says of what stands on each building (ADR 31 *Lists*, #1025): the
// kinds by count, and a kind's rows, the openings by wall.
import type { Id } from "@sunreye/scene";
import type { Wall } from "./facts.ts";
import type { Row } from "./listing.ts";

/** The kinds a building lists by count, in the order it lists them. */
const COUNTED = ["face", "dormer", "opening", "roofWindow", "balcony"] as const;

export type Counted = (typeof COUNTED)[number];

const isCounted = (kind: string): kind is Counted => COUNTED.some((each) => each === kind);

/** The objects whose rows a list marks: the selection's, or what Back came from. */
export type Marked = readonly Id[];

/** How many of a kind stand on a building. */
export interface Count {
  readonly building: Id;
  readonly name: Counted;
  readonly count: number;
}

/** One line of the Buildings list: a row, or a kind of what stands on a building by its count. */
export type Entry = { readonly row: Row } | { readonly counted: Count };

/** The kind `row` counts as, or none for a row that stands alone. */
function countedAs({ kind, name }: Row): Counted | undefined {
  if (name === "dormer") return "dormer";

  return isCounted(kind) ? kind : undefined;
}

/** The rows listed under the building `id`: those after its row up to the next building's. */
function under(listed: readonly Row[], id: Id): readonly Row[] {
  const at = listed.findIndex((row) => row.depth === 0 && row.id === id);

  if (at < 0) return [];

  const rest = listed.slice(at + 1);
  const end = rest.findIndex((row) => row.depth === 0);

  return end < 0 ? rest : rest.slice(0, end);
}

/** The kinds that stand on the building `id`, each with its count; none that has none. */
export function countsOf(listed: readonly Row[], id: Id): readonly Count[] {
  const rows = under(listed, id);

  return COUNTED.flatMap((name) => {
    const count = rows.filter((row) => countedAs(row) === name).length;

    return count === 0 ? [] : [{ building: id, name, count }];
  });
}

/** `rows` of the Buildings level as lines: what stands on a building by kind and count, but a
 * part, which stays a row. */
export function entriesOf(rows: readonly Row[]): readonly Entry[] {
  return rows.flatMap((row): Entry[] => {
    if (row.depth === 1) return countedAs(row) === undefined ? [{ row }] : [];

    const counts = row.kind === "building" ? countsOf(rows, row.id) : [];

    return [{ row }, ...counts.map((counted): Entry => ({ counted }))];
  });
}

/** The rows of the building `id` of `name`'s kind. */
export const rowsOfKind = (listed: readonly Row[], id: Id, name: Counted): readonly Row[] =>
  under(listed, id).filter((row) => countedAs(row) === name);

/** Rows standing on one wall. */
export interface Walled {
  readonly wall: Wall;
  readonly rows: readonly Row[];
}

/** `rows` as they follow along their walls: one run for each wall, in the order they come. */
export function walledOf(rows: readonly Row[]): readonly Walled[] {
  const runs: { wall: Wall; rows: Row[] }[] = [];

  for (const row of rows) {
    const last = runs.at(-1);

    if (row.wall === undefined) continue;

    if (last?.wall.edge === row.wall.edge) last.rows.push(row);
    else runs.push({ wall: row.wall, rows: [row] });
  }

  return runs;
}
