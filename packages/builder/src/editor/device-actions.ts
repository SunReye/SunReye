// Optimizers and micro-inverters from the menu (ADR 34, #969, #971): on modules where the filter
// picks modules or devices, each of the document's types of either kind attaches the modules
// acted on, and their devices come off, their modules kept. Each is one undo step.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Hit, Id, Refused } from "@sunreye/scene";
import { pickedBy, type Picked } from "./filter.ts";
import type { Picks } from "./picks.ts";

/** Which kind of device an action is of. */
type Device = "optimizer" | "microInverter";

/** Attaches the modules acted on to devices of type `id`. */
export type DeviceAttach = `optimizer.attach.${number}` | `micro.attach.${number}`;

export type DeviceAction = DeviceAttach | "optimizer.detach" | "micro.detach";

export const isDeviceAction = (action: string): action is DeviceAction =>
  action.startsWith("optimizer.") || action.startsWith("micro.");

export const isDeviceAttach = (action: string): action is DeviceAttach =>
  action.startsWith("optimizer.attach.") || action.startsWith("micro.attach.");

export interface Attaching {
  readonly engine: Pick<Engine, "apply" | "elements" | "read">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

/** Each device of `kind` in the scene and its modules. */
function devicesOf(engine: Attaching["engine"], kind: Device): ReadonlyMap<Id, readonly Id[]> {
  const ids = engine
    .elements()
    .filter((element) => element.kind === kind)
    .map(({ id }) => id);

  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return new Map();

  return new Map(
    [...reading.derived].flatMap(([id, value]) =>
      value.kind === kind ? [[id, value.modules] as const] : [],
    ),
  );
}

/** The modules `picked` names: a module itself, a device its own. */
function modulesIn(picked: readonly Picked[], devices: ReadonlyMap<Id, readonly Id[]>): Id[] {
  return picked.flatMap(({ id, kind }) => {
    if (kind === "module") return [id];

    return kind === "optimizer" || kind === "microInverter" ? [...(devices.get(id) ?? [])] : [];
  });
}

/** Both kinds' devices in one map. */
const allDevices = (engine: Attaching["engine"]): ReadonlyMap<Id, readonly Id[]> =>
  new Map([...devicesOf(engine, "optimizer"), ...devicesOf(engine, "microInverter")]);

/** The devices of `devices` one of whose modules is among `modules`. */
const under = (devices: ReadonlyMap<Id, readonly Id[]>, modules: readonly Id[]): Id[] =>
  [...devices].flatMap(([id, held]) =>
    held.some((module) => modules.includes(module)) ? [id] : [],
  );

type MenuType = { readonly action: DeviceAttach; readonly name: string };

/** The types of `kind` the document carries, as menu items. */
function typesOf(picks: Picks, kind: Device): MenuType[] {
  return picks.known.elements.flatMap(({ id, kind: held, name = "" }): MenuType[] => {
    if (kind === "optimizer" && held === "optimizerType")
      return [{ action: `optimizer.attach.${id}` as const, name }];

    return kind === "microInverter" && held === "microInverterType"
      ? [{ action: `micro.attach.${id}` as const, name }]
      : [];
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
  { engine, picks }: Pick<Attaching, "engine" | "picks">,
): readonly { readonly action: DeviceAction; readonly name?: string }[] {
  const selected = actedOn(hit, picks);

  if (selected === undefined) return [];

  const modules = modulesIn(selected, allDevices(engine));
  const optimized = under(devicesOf(engine, "optimizer"), modules).length > 0;
  const micro = under(devicesOf(engine, "microInverter"), modules).length > 0;

  return [
    ...typesOf(picks, "optimizer"),
    ...(optimized ? [{ action: "optimizer.detach" as const }] : []),
    ...typesOf(picks, "microInverter"),
    ...(micro ? [{ action: "micro.detach" as const }] : []),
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
