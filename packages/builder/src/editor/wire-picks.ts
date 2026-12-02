// What a press in Wire is on (ADR 31, #960, #972, #1023): a module or the micro-inverter it is
// under, the string or AC circuit it is wired into and what a drag from it does; what is to wire
// and what the menu offers for it; and a string put on another input.
import type { Id } from "@sunreye/scene";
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

/** The string or AC circuit `one` is wired into, and whether it is that one's last; none where
 * it is in none. */
export function wiredOf(one: Wirable, { reads }: Desk): { into: Id; last: boolean } | undefined {
  const reading = reads.read([one.id]);
  const value = "refused" in reading ? undefined : reading.derived.get(one.id);
  let into: Id | undefined;

  if (value?.kind === "module") into = value.string;
  else if (value?.kind === "microInverter") into = value.acCircuit;

  if (into === undefined) return undefined;

  const held = reads.read([into]);
  const wired = "refused" in held ? undefined : held.derived.get(into);
  let members: readonly Id[] = [];

  if (wired?.kind === "string") members = wired.modules;
  else if (wired?.kind === "acCircuit") members = wired.microInverters;

  return { into, last: members.at(-1) === one.id };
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

  return [
    ...[...picked, ...others].map(({ id, name = "" }) => ({ action: wireInto(id), name })),
    { action: "wire.new" },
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
