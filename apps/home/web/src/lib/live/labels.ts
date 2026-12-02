// What the live scene shows (ADR 35 *Live dashboard*, *Labels*): each string tinted by its share of
// its own peak, and a chip per string, inverter, battery, car and plant flow, all from the live
// values alone: a string without one has no chip and no tint, never a model's figure. Pure: no
// three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's own values, read in place. */
import type { SceneObject, Vec3 } from "@sunreye/builder";
import { PLANT, type PvString, type Values } from "../api/core.ts";
import { formatFigure } from "../detail/figures.ts";
import type { EquipmentKind } from "../equipment-kinds.ts";
import { inverterPower } from "../inverter-power.ts";

/** What the live scene is built from. */
export interface Live3d {
  /** The layout's strings, by the core's ids. */
  readonly strings: readonly Readonly<PvString>[];
  /** The layout's scene string ids to the core's (ADR 34 *Two ids*). */
  readonly sceneStrings: Readonly<Record<string, number | undefined>>;
  /** The scene's strings, equipment objects and car places, where their labels hang. */
  readonly objects: readonly SceneObject[];
  /** By device id, its estimated series (ADR 17). */
  readonly estimated: Readonly<Record<string, readonly string[] | undefined>>;
  /** By device id, the series its profile publishes; none before capabilities are read. */
  readonly published?: Readonly<Record<string, readonly string[] | undefined>>;
  readonly values: Values["devices"];
  /** When each stale value was last read; none while none is. */
  readonly stale?: Values["stale"];
}

/** What a chip shows; signs follow ADR 4 (grid positive importing, battery charging). */
export type ChipKind = Extract<
  EquipmentKind,
  "string" | "inverter" | "battery" | "grid" | "house" | "ev"
>;

/** One label chip. */
export interface Chip {
  /** Unique within the scene. */
  readonly key: string;
  /** The detail sheet it opens (lib/detail/figures.ts). */
  readonly id: string;
  readonly kind: ChipKind;
  /** A string's name; null for equipment. */
  readonly name: string | null;
  readonly watts: number | null;
  readonly soc: number | null;
  /** Split from its MPPT input's power, not measured (ADR 17). */
  readonly estimated: boolean;
  /** Past its gap threshold (ADR 3), shown at its last value. */
  readonly stale: boolean;
  /** Where its object hangs its label in the scene; null for a chip that stands for none. */
  readonly leader: Vec3 | null;
}

export interface LiveScene {
  readonly chips: readonly Chip[];
  /** By scene string id, its share of its own peak, 0 to 1; null where it has no value. */
  readonly shares: ReadonlyMap<number, number | null>;
}

interface Reading {
  readonly watts: number | null;
  readonly soc?: number | null;
  readonly estimated?: boolean;
  readonly stale?: boolean;
}

function chip(
  key: string,
  id: string,
  kind: ChipKind,
  reading: Reading,
  leader: Vec3 | null,
  name: string | null = null,
): Chip {
  const { watts, soc = null, estimated = false, stale = false } = reading;

  return { key, id, kind, name, watts, soc, estimated, stale, leader };
}

const stringSeries = (string: Readonly<PvString>): string => `pv.string.power[${string.id}]`;

/** A scene string's row of the layout, by the core's id of it. */
function rowOf(input: Live3d, { id }: SceneObject): Readonly<PvString> | undefined {
  const core = input.sceneStrings[String(id)];

  return core === undefined ? undefined : input.strings.find((string) => string.id === core);
}

/** A string's live power; none while it has no value. */
const wattsOf = (input: Live3d, string: Readonly<PvString>): number | undefined =>
  input.values[String(string.device)]?.[stringSeries(string)];

/** Of its own peak, 0 to 1; null without a value. */
function share(input: Live3d, string: Readonly<PvString>): number | null {
  const watts = wattsOf(input, string);
  const peak = string.modules * string.datasheet.pmax;

  return watts === undefined || peak <= 0 ? null : Math.min(Math.max(watts / peak, 0), 1);
}

/** At its label's anchor; none while it has no value. */
function stringChip(input: Live3d, string: Readonly<PvString>, at: Vec3): Chip[] {
  const device = String(string.device);
  const series = stringSeries(string);
  const watts = wattsOf(input, string);
  const id = formatFigure({ kind: "string", id: string.id });

  if (watts === undefined) return [];

  const reading = {
    watts,
    estimated: input.estimated[device]?.includes(series) ?? false,
    stale: input.stale?.[device]?.[series] !== undefined,
  };

  return [chip(id, id, "string", reading, at, string.name)];
}

/** A device's power series and whether it is stale; null without a value. */
function seriesReading(input: Live3d, device: number | string, series: string): Reading | null {
  const watts = input.values[device]?.[series];

  return watts === undefined
    ? null
    : { watts, stale: input.stale?.[device]?.[series] !== undefined };
}

function batteryReading(input: Live3d, device: number | string): Reading | null {
  const power = seriesReading(input, device, "battery.power");

  return power === null ? null : { ...power, soc: input.values[device]?.["battery.soc"] ?? null };
}

/** An inverter's AC power, as its sheet reads it; its PV power where its profile maps none. */
const inverterReading = (input: Live3d, device: string): Reading | null =>
  seriesReading(input, device, inverterPower(input.published?.[device]));

/** A chip for a reading; none without one. */
const at = (
  key: string,
  id: string,
  kind: ChipKind,
  read: Reading | null,
  leader: Vec3 | null,
): Chip[] => (read === null ? [] : [chip(key, id, kind, read, leader)]);

/** The equipment object of `equipment` of `device` the scene has, if any. */
const objectOf = (input: Live3d, equipment: string, device?: number): SceneObject | undefined =>
  input.objects.find(
    (object) =>
      object.kind === "equipment" && object.equipment === equipment && object.device === device,
  );

/** The inverters' chips: on each equipment object, and for the devices the strings name that
 * have none, beside the rest. */
function inverters(input: Live3d): Chip[] {
  const devices = [...new Set(input.strings.map((string) => string.device))];

  const placed = input.objects.flatMap(({ kind, equipment, device }) =>
    kind === "equipment" && equipment === "inverter" && device !== undefined ? [device] : [],
  );

  return [...new Set([...devices, ...placed])].flatMap((device) =>
    at(
      `inverter-${device}`,
      "inverter",
      "inverter",
      inverterReading(input, String(device)),
      objectOf(input, "inverter", device)?.at ?? null,
    ),
  );
}

/** The battery's chip: a battery object's device's own, else the plant's. */
function battery(input: Live3d): Chip[] {
  const objects = input.objects.filter(
    ({ kind, equipment }) => kind === "equipment" && equipment === "battery",
  );

  if (objects.length === 0)
    return at("battery", "battery", "battery", batteryReading(input, PLANT), null);

  return objects.flatMap(({ device, at: place }) =>
    device === undefined
      ? []
      : at(`battery-${device}`, "battery", "battery", batteryReading(input, String(device)), place),
  );
}

/** A chip on each car place whose loadpoint reports a connected vehicle. */
function cars(input: Live3d): Chip[] {
  return input.objects.flatMap(({ kind, device, at: place }): Chip[] => {
    if (kind !== "car" || device === undefined) return [];

    const values = input.values[String(device)];

    if (values?.["ev.connected"] !== 1) return [];

    const id = formatFigure({ kind: "ev", id: device });
    const stale = input.stale?.[String(device)]?.["ev.charge.power"] !== undefined;

    return [
      chip(
        id,
        id,
        "ev",
        { watts: values["ev.charge.power"] ?? null, soc: values["ev.vehicle.soc"] ?? null, stale },
        place,
      ),
    ];
  });
}

export function liveScene(input: Live3d): LiveScene {
  const strings = input.objects.flatMap((object): [SceneObject, Readonly<PvString>][] => {
    const row = object.kind === "string" ? rowOf(input, object) : undefined;

    return row === undefined ? [] : [[object, row]];
  });

  return {
    chips: [
      ...strings.flatMap(([object, row]) => stringChip(input, row, object.at)),
      ...at(
        "grid",
        "grid",
        "grid",
        seriesReading(input, PLANT, "grid.power"),
        objectOf(input, "grid")?.at ?? null,
      ),
      ...at("house", "house", "house", seriesReading(input, PLANT, "load.power"), null),
      ...battery(input),
      ...inverters(input),
      ...cars(input),
    ],
    shares: new Map(strings.map(([object, row]) => [object.id, share(input, row)])),
  };
}
