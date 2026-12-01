/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine's derived values, read in place. */
// Where module fields lie (ADR 35, #992): the carrier of each, and the roof face, balcony side
// or rack field it names.
import type { Carrier, Derived, Engine, Id, RailingSide } from "@sunreye/scene";

/** What modules lie on, by the id the engine's `face` carries: a roof face, a balcony with the
 * `side` of its railing, or a rack field. */
export interface CarrierTarget {
  readonly on: Id;
  readonly side?: RailingSide;
}

/** The target `carrier` names: its roof face, or its balcony with its railing side. */
export const targetOf = (carrier: Carrier): CarrierTarget =>
  carrier.kind === "roofFace" ? { on: carrier.face } : { on: carrier.balcony, side: carrier.side };

/** What `engine` reads of `fields`; nothing where it refuses. */
export function readFields(
  engine: Pick<Engine, "read">,
  fields: readonly Id[],
): ReadonlyMap<Id, Derived> {
  const reading = fields.length === 0 ? undefined : engine.read([...new Set(fields)]);

  return reading === undefined || "refused" in reading ? new Map() : reading.derived;
}

/** The carrier of each of `fields` among `values`, in order: a rack field's is its roof face.
 * None where it is refused. */
export function carriersOf(
  values: ReadonlyMap<Id, Derived>,
  fields: readonly Id[],
): readonly Carrier[] {
  return fields.flatMap((field) => {
    const value = values.get(field);

    // A racked module's field is its rack field, on its roof face; none on the ground.
    if (value?.kind === "rackField")
      return value.part === undefined || value.face === undefined
        ? []
        : [{ kind: "roofFace" as const, part: value.part, face: value.face }];

    return value?.kind === "moduleField" ? [value.carrier] : [];
  });
}

/** The rack fields among `fields` as `values` read them, each whether it stands on the ground:
 * it lies on no roof face. */
export function rackFieldsOf(
  values: ReadonlyMap<Id, Derived>,
  fields: readonly Id[],
): ReadonlyMap<Id, boolean> {
  return new Map(
    fields.flatMap((field): [Id, boolean][] => {
      const value = values.get(field);

      return value?.kind === "rackField" ? [[field, value.face === undefined]] : [];
    }),
  );
}
