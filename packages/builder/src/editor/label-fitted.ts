// What a label says of a device or circuit beyond its name (#974): an optimizer's or
// micro-inverter's type and modules, a circuit's micro-inverters and their AC rating.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Id, Reading } from "@sunreye/scene";
import type { Said } from "./labels.ts";
import { objectWords } from "./row-words.ts";

/** What a label says of a device or circuit beyond its name (#974): an optimizer's or
 * micro-inverter's type and how many modules it serves, a circuit's micro-inverter count and
 * their AC rating in watts. */
export type Fitted =
  | { readonly type: string; readonly modules: number }
  | { readonly micros: number; readonly rating: number };

/** Type `id`'s maker and model, and, for a micro-inverter's, its AC rating, as `reading` has it. */
function typeOf(
  id: Id,
  reading: Reading | undefined,
): { readonly name: string; readonly rating: number } | undefined {
  const held = reading?.derived.get(id);

  if (held?.kind !== "optimizerType" && held?.kind !== "microInverterType") return undefined;

  const { maker, model } = held.datasheet;

  return {
    name: `${maker} ${model}`,
    rating: "acRating" in held.datasheet ? held.datasheet.acRating : 0,
  };
}

/** What an optimizer's, micro-inverter's or AC circuit's label says beyond its name, as `reading`
 * reads it (#974): none for any other object. */
export function fittedOf(
  values: Derived | undefined,
  reading: Reading | undefined,
): Fitted | undefined {
  if (values?.kind === "optimizer" || values?.kind === "microInverter") {
    const type = typeOf(values.type, reading);

    return type && { type: type.name, modules: values.modules.length };
  }

  if (values?.kind !== "acCircuit") return undefined;

  const rating = values.microInverters.reduce((sum, micro) => {
    const held = reading?.derived.get(micro);

    return sum + (held?.kind === "microInverter" ? (typeOf(held.type, reading)?.rating ?? 0) : 0);
  }, 0);

  return { micros: values.microInverters.length, rating };
}

/** What the Strings level's picked string or AC circuit `id` hangs its label on, and says: its
 * first module, which for a circuit is its first micro-inverter's (#974). */
export function hungOf(
  id: Id,
  reading: (ids: readonly Id[]) => Reading | undefined,
): { readonly first: Id; readonly says: Said } | undefined {
  const read = reading([id]);
  const values = read?.derived.get(id);

  if (values?.kind === "string") {
    const [first] = values.modules;

    return first === undefined
      ? undefined
      : { first, says: { kind: "string", name: values.name, values } };
  }

  if (values?.kind !== "acCircuit") return undefined;

  const micro = read?.derived.get(values.microInverters[0] ?? id);
  const [first] = micro?.kind === "microInverter" ? micro.modules : [];
  const fitted = fittedOf(values, read);

  return first === undefined || fitted === undefined
    ? undefined
    : {
        first,
        says: {
          kind: "acCircuit",
          name: objectWords({ kind: "acCircuit", values }),
          values,
          fitted,
        },
      };
}
