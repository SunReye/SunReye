// Which of the elements a Duplicate created are the copies of what was selected (ADR 31
// *Duplicate*, #925). The engine's answer names the created ids and no original: a copied
// building's is the one created element without a value; a copied part's is found by where it
// stands, as the parts standing on its faces are copied with it; an item's or an obstacle's is the
// one created element of its kind.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id } from "@sunreye/scene";
import type { Picked } from "./filter.ts";
import { groundKindOf } from "./ground-handles.ts";
import { isRoofKind, pickedAs, ROOF_KINDS, type RoofKind } from "./roof-kinds.ts";

type Corners = readonly (readonly [number, number])[];

/** Metres two places may differ by and be one. */
const NEAR = 1e-6;

/** The wall line's corners of part `id`, x and z, in their ids' order: a copy's are numbered
 * as its original's are. */
function cornersOf(engine: Pick<Engine, "read">, id: Id): Corners {
  const reading = engine.read([id]);

  if ("refused" in reading) return [];

  return [...reading.derived]
    .toSorted(([a], [b]) => a - b)
    .flatMap(([, value]) => (value.kind === "point" ? [[value.x, value.z] as const] : []));
}

/** Whether `copy` is `original` carried `east`. */
const carried = (original: Corners, copy: Corners, east: number): boolean =>
  original.length === copy.length &&
  original.every(([x, z], at) => {
    const [toX = NaN, toZ = NaN] = copy[at] ?? [];

    return Math.abs(toX - x - east) < NEAR && Math.abs(toZ - z) < NEAR;
  });

/** The copies of the parts `originals` among the parts `created`, both in their ids' order. A
 * part standing on a face is newer than the face's part, so the first part created is the first
 * original's copy: it tells how far east every copy stands. */
function partsOf(
  engine: Pick<Engine, "read">,
  originals: readonly Id[],
  created: readonly Id[],
): readonly Id[] {
  const stood = created.map((id) => [id, cornersOf(engine, id)] as const);
  const [first] = originals.map((id) => cornersOf(engine, id));
  const east = (stood[0]?.[1][0]?.[0] ?? NaN) - (first?.[0]?.[0] ?? NaN);

  return originals.flatMap((id) => {
    const corners = cornersOf(engine, id);
    const copy = stood.find(([, theirs]) => carried(corners, theirs, east));

    return copy === undefined ? [] : [copy[0]];
  });
}

/** Whether `kind` is a roof item's that a Duplicate copies: existing PV is not copied. */
const copied = (kind: string | undefined): kind is RoofKind =>
  isRoofKind(kind) && ROOF_KINDS[kind].copies;

/** The roof items among what a Duplicate created, where `picked` roof items were copied: a copied
 * house's own are none of them. A window is picked as its own kind. */
function roofItemsOf(picked: number, created: readonly Id[], changed: Answer["changed"]): Picked[] {
  if (picked === 0) return [];

  return created.flatMap((id): Picked[] => {
    const kind = changed.derived.get(id)?.kind;

    if (!copied(kind)) return [];

    return [{ id, kind: pickedAs(kind) }];
  });
}

/** The copies of `selection` among what the Duplicate that answered `answer` created. */
export function copiesOf(
  engine: Pick<Engine, "read">,
  selection: readonly Picked[],
  { created, changed }: Answer,
): readonly Picked[] {
  const byId = selection.toSorted((a, b) => a.id - b.id);

  const named = (kind: Picked["kind"]): Id[] =>
    byId.flatMap((picked) => (picked.kind === kind ? [picked.id] : []));

  // A building is the one element without a value: its copies come in its originals' order.
  const buildings = created.filter((id) => !changed.derived.has(id));
  const parts = created.filter((id) => changed.derived.get(id)?.kind === "part");

  const lying = roofItemsOf(
    named("roofItem").length + named("roofWindow").length,
    created,
    changed,
  );

  // An item's copy is one created element of its kind, in its original's order;
  // a copied building's own items are none of them.
  const kinded = (kind: "opening" | "balcony"): Picked[] =>
    named(kind).length === 0
      ? []
      : created.flatMap((id) => (changed.derived.get(id)?.kind === kind ? [{ id, kind }] : []));

  // What stands on the ground is copied as one created item of its kind, in its original's
  // order; a fence's points and lines are not picked.
  const grounded = created.flatMap((id) => {
    const kind = groundKindOf(changed.derived.get(id));

    return kind === undefined ? [] : [{ id, kind }];
  });

  return [
    ...buildings
      .slice(0, named("building").length)
      .map((id) => ({ id, kind: "building" as const })),
    ...partsOf(engine, named("part"), parts).map((id) => ({ id, kind: "part" as const })),
    ...lying,
    ...kinded("opening"),
    ...kinded("balcony"),
    ...grounded,
  ];
}
