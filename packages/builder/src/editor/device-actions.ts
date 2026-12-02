// Optimizers and micro-inverters from the menu (ADR 34, #969, #971): on modules where the filter
// picks modules or devices, each of the document's types of either kind attaches the modules
// acted on, and their devices come off, their modules kept. Each is one undo step.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Hit, Id, Refused } from "@sunreye/scene";
import { pickedBy, type Picked } from "./filter.ts";
import type { Picks } from "./picks.ts";
import type { DeviceKind } from "./devices.ts";
import { readKinds } from "./read-kinds.ts";

/** Attaches the modules acted on to devices of type `id`. */
export type DeviceAttach = `optimizer.attach.${number}` | `microInverter.attach.${number}`;

export type DeviceAction = DeviceAttach | "optimizer.detach" | "microInverter.detach";

export const isDeviceAction = (action: string): action is DeviceAction =>
  action.startsWith("optimizer.") || action.startsWith("microInverter.");

export const isDeviceAttach = (action: string): action is DeviceAttach =>
  action.startsWith("optimizer.attach.") || action.startsWith("microInverter.attach.");

export interface Attaching {
  readonly engine: Pick<Engine, "apply" | "elements" | "read">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

/** Each device of `kind` in the scene and its modules. */
const devicesOf = (engine: Attaching["engine"], kind: DeviceKind): ReadonlyMap<Id, readonly Id[]> =>
  new Map(readKinds(engine, engine.elements(), [kind]).map(([id, value]) => [id, value.modules]));

/** The modules `picked` names: a module itself, a device its own. */
export function modulesIn(
  picked: readonly Picked[],
  devices: ReadonlyMap<Id, readonly Id[]>,
): Id[] {
  return picked.flatMap(({ id, kind }) => {
    if (kind === "module") return [id];

    return kind === "optimizer" || kind === "microInverter" ? [...(devices.get(id) ?? [])] : [];
  });
}

/** Both kinds' devices in one map. */
export const allDevices = (engine: Attaching["engine"]): ReadonlyMap<Id, readonly Id[]> =>
  new Map([...devicesOf(engine, "optimizer"), ...devicesOf(engine, "microInverter")]);

/** The devices of `devices` one of whose modules is among `modules`. */
const under = (devices: ReadonlyMap<Id, readonly Id[]>, modules: readonly Id[]): Id[] =>
  [...devices].flatMap(([id, held]) =>
    held.some((module) => modules.includes(module)) ? [id] : [],
  );

type MenuType = {
  readonly action: DeviceAttach;
  readonly name: string;
  readonly ticked?: true;
};

/** The type of device each of `modules` is under, or none for a module under no device. */
function typeUnder(
  engine: Attaching["engine"],
  kind: DeviceKind,
  modules: readonly Id[],
): readonly (Id | undefined)[] {
  const devices = readKinds(engine, engine.elements(), [kind]);

  return modules.map(
    (module) => devices.find(([, { modules: held }]) => held.includes(module))?.[1].type,
  );
}

/** What attaches the type `id`, an element of kind `held`, as a device of `kind`; none for an
 * element that is no type of that kind. */
function attachOf(kind: DeviceKind, held: string, id: Id): DeviceAttach | undefined {
  if (kind === "optimizer" && held === "optimizerType") return `optimizer.attach.${id}`;

  return kind === "microInverter" && held === "microInverterType"
    ? `microInverter.attach.${id}`
    : undefined;
}

/** The types of `kind` the document carries, as menu items; the one every module of `modules` is
 * under is ticked. */
function typesOf(
  { engine, picks }: Pick<Attaching, "engine" | "picks">,
  kind: DeviceKind,
  modules: readonly Id[],
): MenuType[] {
  const current = typeUnder(engine, kind, modules);

  return picks.known.elements.flatMap(({ id, kind: held, name = "" }): MenuType[] => {
    const action = attachOf(kind, held, id);
    const ticked = current.length > 0 && current.every((type) => type === id);

    if (action === undefined) return [];

    return [ticked ? { action, name, ticked } : { action, name }];
  });
}

const ACTED_ON: ReadonlySet<string> = new Set(["module", "optimizer", "microInverter"]);

/** What a right click that struck `hit` acts on, on a module or its device's marker where the
 * filter picks either: the selection where `hit` is in it, else what `hit` picks. */
function actedOn(hit: Hit | undefined, picks: Picks): readonly Picked[] | undefined {
  const struck = hit?.kind === "module" ? pickedBy(picks.filter, hit) : undefined;

  if (struck === undefined || !ACTED_ON.has(struck.kind)) return undefined;

  return picks.picked.some(({ id }) => id === struck.id) ? picks.picked : [struck];
}

/** What a right click that struck `hit` offers: each optimizer and micro-inverter type of the
 * document, and taking off the devices of the modules it acts on. */
export function deviceable(
  hit: Hit | undefined,
  reach: Pick<Attaching, "engine" | "picks">,
): readonly {
  readonly action: DeviceAction;
  readonly name?: string;
  readonly ticked?: true;
}[] {
  const { engine, picks } = reach;
  const selected = actedOn(hit, picks);

  if (selected === undefined) return [];

  const modules = modulesIn(selected, allDevices(engine));
  const optimized = under(devicesOf(engine, "optimizer"), modules).length > 0;
  const micro = under(devicesOf(engine, "microInverter"), modules).length > 0;

  return [
    ...typesOf(reach, "optimizer", modules),
    ...(optimized ? [{ action: "optimizer.detach" as const }] : []),
    ...typesOf(reach, "microInverter", modules),
    ...(micro ? [{ action: "microInverter.detach" as const }] : []),
  ];
}

/** Does `action` on the modules selected, as one undo step. */
export function deviced(action: DeviceAction, { engine, picks, stepped }: Attaching): void {
  const modules = modulesIn(picks.picked, allDevices(engine));

  if (modules.length === 0) return;

  if (isDeviceAttach(action)) {
    const type = Number(action.slice(action.lastIndexOf(".") + 1));

    stepped(engine.apply({ op: "attach", ids: modules, type }));

    return;
  }

  const kind = action === "optimizer.detach" ? "optimizer" : "microInverter";
  const taken = under(devicesOf(engine, kind), modules);

  if (taken.length > 0) stepped(engine.apply({ op: "delete", ids: taken }));
}
