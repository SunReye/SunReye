// Where module fields lie (ADR 35, #992): the carrier of each, and the roof face or railing side
// it names.
import type { Carrier, Engine, Id, RailingSide } from "@sunreye/scene";

/** The roof face or balcony a carrier lies on, with the railing side of the latter. */
export const placeOf = (carrier: Carrier): { readonly face: Id; readonly side?: RailingSide } =>
  carrier.kind === "roofFace"
    ? { face: carrier.face }
    : { face: carrier.balcony, side: carrier.side };

/** The carrier of each of `fields`, in order, as `engine` reads them: a rack field's is its roof
 * face. None where it is refused. */
export function carriersOf(
  engine: Pick<Engine, "read">,
  fields: readonly Id[],
): readonly Carrier[] {
  const reading = fields.length === 0 ? undefined : engine.read([...new Set(fields)]);

  if (reading === undefined || "refused" in reading) return [];

  return fields.flatMap((field) => {
    const value = reading.derived.get(field);

    // A racked module's field is its rack field, on its roof face; none on the ground.
    if (value?.kind === "rackField")
      return value.part === undefined || value.face === undefined
        ? []
        : [{ kind: "roofFace" as const, part: value.part, face: value.face }];

    return value?.kind === "moduleField" ? [value.carrier] : [];
  });
}

/** The rack fields among `fields`, as `engine` reads them, each whether it stands on the ground:
 * it lies on no roof face. */
export function rackFieldsOf(
  engine: Pick<Engine, "read">,
  fields: readonly Id[],
): ReadonlyMap<Id, boolean> {
  const reading = fields.length === 0 ? undefined : engine.read([...new Set(fields)]);

  if (reading === undefined || "refused" in reading) return new Map();

  return new Map(
    fields.flatMap((field): [Id, boolean][] => {
      const value = reading.derived.get(field);

      return value?.kind === "rackField" ? [[field, value.face === undefined]] : [];
    }),
  );
}
