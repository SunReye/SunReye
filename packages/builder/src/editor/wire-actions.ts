// What the Wire mode is asked for (ADR 35 *Wiring a selection*, *Auto-stringing*, #960), from the
// menu, the toolbar and the Strings level: the modules to wire wired into a string or a new one,
// unwired or dropped, the modules in no string selected, and a roof face auto-strung.
import type { Element, Engine, Hit, Id, Operation } from "@sunreye/scene";
import type { Filter } from "./filter.ts";
import { looseOf, unstrungOf } from "./strings.ts";

/** Wires the modules to wire into string `id`. */
export type WireInto = `wire.into.${number}`;

/** Auto-strings roof face `id`. */
export type WireAuto = `wire.auto.${number}`;

export type WireAction =
  | WireInto
  | WireAuto
  | "wire.new"
  | "wire.unwire"
  | "wire.drop"
  | "wire.loose";

export const isWireAction = (action: string): action is WireAction => action.startsWith("wire.");

export const isWireInto = (action: string): action is WireInto => action.startsWith("wire.into.");

export const isWireAuto = (action: string): action is WireAuto => action.startsWith("wire.auto.");

export const wireInto = (string: Id): WireInto => `wire.into.${string}`;

export const wireAuto = (face: Id): WireAuto => `wire.auto.${face}`;

/** The id a wiring action ends in. */
const named = (action: WireInto | WireAuto): Id =>
  Number(action.slice(action.lastIndexOf(".") + 1));

/** The step `action` takes with `modules`; none for one that only changes what is selected. */
export function stepOf(action: WireAction, modules: readonly Id[]): Operation | undefined {
  if (action === "wire.unwire") return { op: "unwire", ids: modules };

  if (action === "wire.new") return { op: "wire", ids: modules, into: "new" };

  if (isWireAuto(action)) return { op: "autoString", face: named(action) };

  return isWireInto(action) ? { op: "wire", ids: modules, into: named(action) } : undefined;
}

/** The roof face a `hit` is on: the face itself, or a module's field's. */
function faceOf(engine: Pick<Engine, "read">, hit: Hit): Id | undefined {
  if (hit.kind === "face") return hit.id;

  const reading = hit.field === undefined ? undefined : engine.read([hit.field]);

  const field =
    reading === undefined || "refused" in reading ? undefined : reading.derived.get(hit.field ?? 0);

  return field?.kind === "moduleField" ? field.carrier.face : undefined;
}

/** What a right click that struck `hit` offers where the `filter` offers Wire: auto-stringing,
 * on a roof face that holds modules in no string, or on one of its modules. */
export function autoStringable(
  hit: Hit | undefined,
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  { modes }: Readonly<Filter>,
): readonly { readonly action: WireAuto }[] {
  const face = hit === undefined || !modes.includes("wire") ? undefined : faceOf(engine, hit);

  if (face === undefined) return [];

  const unstrung = unstrungOf(engine, elements, looseOf(engine, elements));

  return unstrung.some((each) => each.face === face) ? [{ action: wireAuto(face) }] : [];
}
