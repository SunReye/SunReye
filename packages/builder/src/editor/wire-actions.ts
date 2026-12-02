// What the Wire mode is asked for (ADR 35 *Wiring a selection*, *Auto-stringing*, #960), from the
// menu, the toolbar and the Strings level: the modules to wire wired into a string or a new one,
// unwired or dropped, the modules in no string selected, and a roof face auto-strung; the
// micro-inverters to wire into an AC circuit or a new one, and those on no circuit selected
// (#972).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Element, Engine, Hit, Id, Operation, Refused } from "@sunreye/scene";
import { readFields, rackFieldsOf } from "./carriers.ts";
import { autoTargetsOf } from "./face-counts.ts";
import type { Filter } from "./filter.ts";
import { allDevices, modulesIn } from "./device-actions.ts";
import type { Picks } from "./picks.ts";
import { readKinds } from "./read-kinds.ts";
import { faceUnder } from "./roof.ts";
import { unwiredOf } from "./unwired.ts";

/** Wires the modules to wire into string `id`, or the micro-inverters to wire into AC circuit
 * `id`. */
export type WireInto = `wire.into.${number}`;

/** Auto-strings roof face, balcony or rack field `id`. */
export type WireAuto = `wire.auto.${number}`;

/** Puts the string the last drag made or extended on input `input` of inverter `device` (ADR 31
 * *The input*). */
export type WireInput = `wire.input.${number}.${number}`;

export type WireAction =
  | WireInto
  | WireAuto
  | WireInput
  | "wire.new"
  | "wire.unwire"
  | "wire.drop"
  | "wire.unwired"
  | "wire.unwiredMicroInverters";

export const isWireAction = (action: string): action is WireAction => action.startsWith("wire.");

export const isWireInto = (action: string): action is WireInto => action.startsWith("wire.into.");

export const isWireAuto = (action: string): action is WireAuto => action.startsWith("wire.auto.");

export const isWireInput = (action: string): action is WireInput =>
  action.startsWith("wire.input.");

export const wireInto = (string: Id): WireInto => `wire.into.${string}`;

export const wireInput = (device: number, input: number): WireInput =>
  `wire.input.${device}.${input}`;

/** An inverter's MPPT input, from 1. */
export interface Input {
  readonly device: number;
  readonly input: number;
}

/** The inverter and input a `wire.input` action names. */
export function inputOf(action: WireInput): Input {
  const [device = 0, input = 0] = action.slice("wire.input.".length).split(".").map(Number);

  return { device, input };
}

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

/** The rack field `id` is, or is a module of. */
function rackOf(engine: Pick<Engine, "read">, id: Id): Id | undefined {
  const reading = engine.read([id]);
  const struck = "refused" in reading ? undefined : reading.derived.get(id);
  const field = struck?.kind === "module" ? struck.field : id;

  return rackFieldsOf(readFields(engine, [field]), [field]).has(field) ? field : undefined;
}

/** What auto-stringing takes for what `hit` struck: a rack field or a racked module's rack field,
 * else the roof face a face or a module lies on; nothing for what else stands on a face. */
function autoTargetUnder(
  engine: Pick<Engine, "read">,
  { kind, id }: Readonly<Hit>,
): Id | undefined {
  if (kind === "roofItem" || kind === "groundRackField") return rackOf(engine, id);

  if (kind !== "face" && kind !== "module") return undefined;

  return rackOf(engine, id) ?? faceUnder(engine, id);
}

/** What a right click that struck `hit` offers where the `filter` offers Wire, or picks modules
 * where `crossing`, a host with levels, which goes to the Strings level: auto-stringing, on a roof face or rack field
 * that holds modules in no string, or on one of its modules. */
export function autoStringable(
  hit: Hit | undefined,
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  { modes, pickable }: Readonly<Filter>,
  crossing = false,
): readonly { readonly action: WireAuto }[] {
  const struck =
    hit !== undefined &&
    (modes.includes("wire") || (crossing && pickable.includes("module") && hit.kind === "face"))
      ? autoTargetUnder(engine, hit)
      : undefined;

  if (struck === undefined) return [];

  const targets = autoTargetsOf(engine, elements, unwiredOf(engine, elements));

  return targets.some((each) => each.on === struck) ? [{ action: wireAuto(struck) }] : [];
}

/** Wires the modules acted on into string `id`: from a module's menu, not Wire mode's own
 * selection (ADR 31 *The menu*, #1017). */
export type StringInto = `string.into.${number}`;

export type StringAction = StringInto | "string.new" | "string.none";

export const isStringInto = (action: string): action is StringInto =>
  action.startsWith("string.into.");

export const isStringAction = (action: string): action is StringAction =>
  action.startsWith("string.");

export interface Stringing {
  readonly engine: Pick<Engine, "apply" | "elements" | "read">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

interface MenuString {
  readonly action: StringAction;
  readonly name?: string;
  readonly ticked?: true;
}

/** The string each module of `modules` is wired into, none for a module in none, and whether any is
 * under a micro-inverter, which no string takes. */
interface Held {
  readonly of: readonly (Id | undefined)[];
  readonly micro: boolean;
}

function heldBy(engine: Stringing["engine"], modules: readonly Id[]): Held {
  const held = readKinds(engine, engine.elements(), ["module"]).filter(([id]) =>
    modules.includes(id),
  );

  return {
    of: held.map(([, { string }]) => string),
    micro: held.some(([, { microInverter }]) => microInverter !== undefined),
  };
}

/** What a right click that struck `hit` offers on modules: no string, each string, a new one, the
 * string the modules are all in ticked; none where a module is under a micro-inverter. */
export function stringable(
  hit: Hit | undefined,
  { engine, picks }: Pick<Stringing, "engine" | "picks">,
): readonly MenuString[] {
  if (hit?.kind !== "module" || !picks.filter.pickable.includes("module")) return [];

  // The right click selected what it struck: the modules are the selection's, as the step takes.
  const { of, micro } = heldBy(engine, modulesIn(picks.picked, allDevices(engine)));

  if (of.length === 0 || micro) return [];

  const none = of.every((string) => string === undefined);

  return [
    none ? { action: "string.none", ticked: true } : { action: "string.none" },
    ...picks.known.elements.flatMap(({ id, kind, name = "" }): MenuString[] => {
      if (kind !== "string") return [];

      const action: StringInto = `string.into.${id}`;

      return [
        of.every((string) => string === id) ? { action, name, ticked: true } : { action, name },
      ];
    }),
    { action: "string.new" },
  ];
}

/** Does `action` on the modules selected, as one undo step. */
export function strung(action: StringAction, { engine, picks, stepped }: Stringing): void {
  const ids = modulesIn(picks.picked, allDevices(engine));

  if (ids.length === 0) return;

  if (action === "string.none") stepped(engine.apply({ op: "unwire", ids }));
  else {
    const into =
      action === "string.new" ? "new" : Number(action.slice(action.lastIndexOf(".") + 1));

    stepped(engine.apply({ op: "wire", ids, into }));
  }
}
