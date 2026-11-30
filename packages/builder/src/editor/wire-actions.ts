// What the Wire mode is asked for (ADR 35 *Wiring a selection*, *Auto-stringing*, #960), from the
// menu, the toolbar and the Strings level: the modules to wire wired into a string or a new one,
// unwired or dropped, the modules in no string selected, and a roof face auto-strung; the
// micro-inverters to wire into an AC circuit or a new one, and those on no circuit selected
// (#972).
import type { Element, Engine, Hit, Id, Operation } from "@sunreye/scene";
import { faceUnder } from "./roof.ts";
import type { Filter } from "./filter.ts";
import { facesOf } from "./strings.ts";
import { unwiredOf } from "./unwired.ts";

/** Wires the modules to wire into string `id`, or the micro-inverters to wire into AC circuit
 * `id`. */
export type WireInto = `wire.into.${number}`;

/** Auto-strings roof face `id`. */
export type WireAuto = `wire.auto.${number}`;

export type WireAction =
  | WireInto
  | WireAuto
  | "wire.new"
  | "wire.unwire"
  | "wire.drop"
  | "wire.unwired"
  | "wire.unwiredMicroInverters";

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

/** What a right click that struck `hit` offers where the `filter` offers Wire: auto-stringing,
 * on a roof face that holds modules in no string, or on one of its modules. */
export function autoStringable(
  hit: Hit | undefined,
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  { modes }: Readonly<Filter>,
): readonly { readonly action: WireAuto }[] {
  // A face, or one of its modules: not what else stands on it.
  const face =
    hit !== undefined && modes.includes("wire") && (hit.kind === "face" || hit.kind === "module")
      ? faceUnder(engine, hit.id)
      : undefined;

  if (face === undefined) return [];

  const faces = facesOf(engine, elements, unwiredOf(engine, elements));

  return faces.some((each) => each.face === face) ? [{ action: wireAuto(face) }] : [];
}
