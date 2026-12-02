// What a press in Wire is on (ADR 31, #960, #972, #1023): a module or the micro-inverter it is
// under, the string or AC circuit it is wired into and what a drag from it does; what is to wire
// and what the menu offers for it; and a string put on another input.
import type { Derived, Id } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import type { Item } from "./menu.ts";
import type { Desk } from "./mode.ts";
import { wireInto, type Input } from "./wire-actions.ts";

/** What a press can select: a module, or the micro-inverter one is under. */
export interface Wirable {
  readonly id: Id;
  readonly microInverter: boolean;
}

/** What is to wire: modules, or micro-inverters. */
export interface ToWire {
  readonly ids: readonly Id[];
  readonly microInverter: boolean;
}

export const NONE: ToWire = { ids: [], microInverter: false };

/** What a drag from a module does: draws a new string or circuit, extends string or circuit
 * `into` from its last, or names the one its module is in and wires nothing. */
export type Drawing =
  | { readonly does: "new" }
  | { readonly does: "extend"; readonly into: Id }
  | { readonly does: "name"; readonly into: Id };

/** What `ray` strikes first, where it is a module: its micro-inverter, where it has one. */
export function wirableAt(ray: Ray, { reads }: Desk): Wirable | undefined {
  const hit = reads.pick(ray);

  if (hit === null || "refused" in hit || hit.kind !== "module") return undefined;

  return hit.microInverter === undefined
    ? { id: hit.id, microInverter: false }
    : { id: hit.microInverter, microInverter: true };
}

/** What `value` is wired into: a module's string, a micro-inverter's AC circuit. */
function intoOf(value: Derived | undefined): Id | undefined {
  if (value?.kind === "module") return value.string;

  return value?.kind === "microInverter" ? value.acCircuit : undefined;
}

/** What string or AC circuit `value` holds, in its order. */
function membersOf(value: Derived | undefined): readonly Id[] {
  if (value?.kind === "string") return value.modules;

  return value?.kind === "acCircuit" ? value.microInverters : [];
}

/** `id` as `reads` read it. */
function readOf(id: Id, { reads }: Desk): Derived | undefined {
  const reading = reads.read([id]);

  return "refused" in reading ? undefined : reading.derived.get(id);
}

/** The string or AC circuit `one` is wired into, and whether it is that one's last; none where
 * it is in none. */
export function wiredOf(one: Wirable, desk: Desk): { into: Id; last: boolean } | undefined {
  const into = intoOf(readOf(one.id, desk));

  if (into === undefined) return undefined;

  return { into, last: membersOf(readOf(into, desk)).at(-1) === one.id };
}

/** What a drag from `on` does. */
export function drawingFrom(on: Wirable, desk: Desk): Drawing {
  const wired = wiredOf(on, desk);

  if (wired === undefined) return { does: "new" };

  return { does: wired.last ? "extend" : "name", into: wired.into };
}

/** `chosen` with `one` added at its end, or taken out where it is among them; started over with
 * `one` where it is of another kind. */
export function toggled(chosen: ToWire, one: Wirable): ToWire {
  if (chosen.ids.length > 0 && chosen.microInverter !== one.microInverter)
    return { ids: [one.id], microInverter: one.microInverter };

  const ids = chosen.ids.includes(one.id)
    ? chosen.ids.filter((id) => id !== one.id)
    : [...chosen.ids, one.id];

  return { ids, microInverter: one.microInverter };
}

/** What the menu offers for what is to wire: each string, or each AC circuit for
 * micro-inverters, the one the Strings level picked first, a new one, unwired, dropped. */
export function itemsOf({ known, string }: Desk, micro: boolean): readonly Item[] {
  const kind = micro ? "acCircuit" : "string";
  const rows = known.elements.filter((element) => element.kind === kind);
  const picked = rows.filter(({ id }) => id === string);
  const others = rows.filter(({ id }) => id !== string);

  const [likeliest, ...more] = [...picked, ...others];

  // Enter takes the likeliest string: the picked one, else the first, else a new one.
  const first: Item =
    likeliest === undefined
      ? { action: "wire.new", enter: true }
      : { action: wireInto(likeliest.id), name: likeliest.name ?? "", enter: true };

  return [
    first,
    ...more.map(({ id, name = "" }): Item => ({ action: wireInto(id), name })),
    ...(likeliest === undefined ? [] : [{ action: "wire.new" } as const]),
    { action: "wire.unwire" },
    { action: "wire.drop" },
  ];
}

/** The modules under `micros`, in their order, as `desk` reads them. */
export function modulesUnder(micros: readonly Id[], { reads }: Desk): readonly Id[] {
  const reading = reads.read(micros);

  if ("refused" in reading) return [];

  return micros.flatMap((micro) => {
    const value = reading.derived.get(micro);

    return value?.kind === "microInverter" ? value.modules : [];
  });
}

/** String `made` put on `input` of inverter `device`: on another inverter, its device first, a
 * step of its own. */
export function putOn(made: Id, { device, input }: Input, { reads, steps }: Desk): void {
  const reading = reads.read([made]);
  const string = "refused" in reading ? undefined : reading.derived.get(made);

  if (string?.kind !== "string") return;

  const ids = [made];

  const moved =
    string.device === device || steps.edit({ op: "set", ids, property: "device", value: device });

  if (moved) steps.edit({ op: "set", ids, property: "input", value: input });
}
