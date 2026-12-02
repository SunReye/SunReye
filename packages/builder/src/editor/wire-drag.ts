// What a Wire drag decides (ADR 31 *Wire: a drag makes a string*, *The chip*, #1023, #1024): where
// it starts, what a module it crosses adds, what its chip says, and what letting it go does; and
// what the Strings level's rows gather.
import type { Id } from "@sunreye/scene";
import { circuitsOf } from "./circuits.ts";
import type { Desk, Pointed } from "./mode.ts";
import { unwiredOf } from "./unwired.ts";
import { modulesUnder, wiredOf, type Drawing, type ToWire, type Wirable } from "./wire-picks.ts";
import type { Gauge } from "./wire-shown.ts";

/** What a drag that draws holds before it crosses anything: a new string its first module, an
 * extended one nothing, as it holds its last already. */
export const startOf = (drawing: Drawing, on: Wirable): readonly Id[] =>
  drawing.does === "new" ? [on.id] : [];

/** `crossed` and `over`, where `over` joins: of the drag's kind, not where it began, not crossed
 * already, and in no string or circuit, as a drag never unwires. */
export function crossing(
  crossed: readonly Id[],
  over: Wirable | undefined,
  on: Wirable,
  desk: Desk,
): readonly Id[] {
  if (over === undefined || over.microInverter !== on.microInverter || over.id === on.id)
    return crossed;

  const joins = !crossed.includes(over.id) && wiredOf(over, desk) === undefined;

  return joins ? [...crossed, over.id] : crossed;
}

/** What letting a drag go does with `ids` crossed: wires them into a new one or the one it
 * extends; gathers its one module, as a tap that slipped; or nothing. */
export function releaseOf(
  drawing: Drawing | undefined,
  ids: readonly Id[],
): "tap" | "new" | Id | undefined {
  if (drawing === undefined || drawing.does === "name" || ids.length === 0) return undefined;

  if (drawing.does === "extend") return drawing.into;

  return ids.length === 1 ? "tap" : "new";
}

/** What a gathering action selects: the modules in no string, or the micro-inverters on no
 * circuit; none for another action. */
export function gathered(action: string, desk: Desk): ToWire | undefined {
  const { reads, known } = desk;

  if (action === "wire.unwired")
    return { ids: unwiredOf(reads, known.elements), microInverter: false };

  if (action !== "wire.unwiredMicroInverters") return undefined;

  return { ids: circuitsOf(reads, known.elements).unwiredMicroInverters, microInverter: true };
}

/** What a drag that draws wires into: a new string or circuit, or the one it extends. */
export const intoOf = (drawing: Exclude<Drawing, { does: "name" }>): "new" | Id =>
  drawing.does === "new" ? "new" : drawing.into;

/** What the chip says of `crossed` drawn `into` by the pointer `pointed`, of micro-inverters
 * where `microInverter`, as the engine fits them; none where it refuses. */
export function gaugeOf(
  crossed: readonly Id[],
  into: "new" | Id,
  { microInverter }: Pick<Wirable, "microInverter">,
  { pixel, kind }: Pick<Pointed, "pixel" | "kind">,
  desk: Desk,
): Gauge | undefined {
  const fit = desk.reads.fit({ ids: crossed, into });

  if ("refused" in fit) return undefined;

  const { fits, ...said } = fit;
  const beyond = crossed.slice(fits);

  return {
    fits,
    past: microInverter ? modulesUnder(beyond, desk) : beyond,
    chip: { ...said, at: pixel, touch: kind === "touch", past: beyond.length > 0 },
  };
}
