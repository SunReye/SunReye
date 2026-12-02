// What a module's label says of its wiring (#961, #972): its string and its place in the wiring
// order, or, under a micro-inverter, the AC circuit that is on and its place there.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Id, Reading } from "@sunreye/scene";
import type { Wired } from "./labels.ts";

/** Where `one` stands among `all`, by name, from 1. */
const placed = (name: string, all: readonly Id[], one: Id): Wired => ({
  name,
  place: all.indexOf(one) + 1,
  of: all.length,
});

/** Micro-inverter `micro`'s AC circuit and its place there, as `reading` reads them. */
function circuitedOf(micro: Id, reading: Reading | undefined): Wired | undefined {
  const under = reading?.derived.get(micro);
  const id = under?.kind === "microInverter" ? under.acCircuit : undefined;
  const circuit = id === undefined ? undefined : reading?.derived.get(id);

  return circuit?.kind === "acCircuit"
    ? placed(circuit.name, circuit.microInverters, micro)
    : undefined;
}

/** A module's string and its place in it, or, under a micro-inverter, the AC circuit that is
 * on and its place there (#972), as `reading` reads them; none where it is in none. */
export function wiredOf(
  id: Id,
  values: Derived | undefined,
  reading: Reading | undefined,
): Wired | undefined {
  if (values?.kind !== "module") return undefined;

  if (values.microInverter !== undefined) return circuitedOf(values.microInverter, reading);

  const string = values.string === undefined ? undefined : reading?.derived.get(values.string);

  return string?.kind === "string" ? placed(string.name, string.modules, id) : undefined;
}
