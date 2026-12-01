// The dashboard's flow lines read live (#985, ADR 34, ADR 21): the host maps each line to its
// device's live value, as the engine knows none. A string's line carries its string power, an
// inverter's its AC power, a battery's its power, a wallbox's its charging power and a meter's the
// grid's, each signed as ADR 4 signs it; direction, colour, share and crossing time are the 2D
// flow's. No value is rest; a device the plant no longer has hides its line. Pure.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's own values, read in place. */
import type { Flowing } from "@sunreye/builder";
import type { FlowLine, FlowSource } from "@sunreye/scene";
import type { Core, Values } from "../api/core.ts";
import { flowColour } from "../energy-colours.ts";
import { DEAD_BAND_W, railPulse, throughputWatts } from "../flow/flow-pulse.ts";
import { buildPowerGraph } from "../flow/power-graph.ts";
import { flowReading } from "../flow/reading.ts";

export interface LiveFacts {
  /** By device id, its series' live values. */
  readonly values: Values["devices"];
  /** The plant's devices: a line of any other's is hidden. None until they are read. */
  readonly devices: ReadonlySet<number> | undefined;
  /** The layout's scene string ids to the core's string ids (ADR 34 *Two ids*). */
  readonly sceneStrings: Readonly<Record<string, number | undefined>>;
  /** The plant's remembered peak, which every rail is drawn against (ADR 21). */
  readonly ceiling: number;
}

/** A line's power and how it reads: its series, which sign runs along the line from what it runs
 * from, and its colour each way. */
interface Reading {
  readonly watts: number | undefined;
  /** 1 where a positive value runs from the line's source to its end, −1 where it runs back. */
  readonly along: 1 | -1;
  readonly colour: (way: "forward" | "back") => string;
}

const SOLAR = flowColour("solar");
const BATTERY = flowColour("battery");
const EV = flowColour("ev");
const IMPORT = flowColour("import");
const EXPORT = flowColour("export");

/** Each source's series by its device's values; a string's by the core's id of it. Charging is
 * positive (ADR 4): it runs from the grid's side into the battery or the car. Importing is
 * positive: from the grid to the meter. */
const READS: Readonly<Record<FlowSource, (line: FlowLine, facts: LiveFacts) => Reading>> = {
  string: (line, facts) => {
    const id = facts.sceneStrings[String(line.from)];
    const series = id === undefined ? undefined : `pv.string.power[${String(id)}]`;

    return { watts: valueOf(line, facts, series), along: 1, colour: () => SOLAR };
  },
  inverter: (line, facts) => ({
    watts: valueOf(line, facts, "inverter.power"),
    along: 1,
    colour: () => SOLAR,
  }),
  battery: (line, facts) => ({
    watts: valueOf(line, facts, "battery.power"),
    along: -1,
    colour: () => BATTERY,
  }),
  wallbox: (line, facts) => ({
    watts: valueOf(line, facts, "ev.charge.power"),
    along: -1,
    colour: () => EV,
  }),
  meter: (line, facts) => ({
    watts: valueOf(line, facts, "grid.power"),
    along: -1,
    colour: (way) => (way === "back" ? IMPORT : EXPORT),
  }),
};

/** `series` of the device of `line`; none where either is missing. */
function valueOf(line: FlowLine, facts: LiveFacts, series: string | undefined): number | undefined {
  return series === undefined ? undefined : facts.values[String(line.device)]?.[series];
}

/** Each line's live state, by what it runs from. */
export function lineFlows(
  lines: readonly FlowLine[],
  facts: LiveFacts,
): ReadonlyMap<number, Flowing> {
  return new Map(lines.map((line) => [line.from, flowing(line, facts)]));
}

function flowing(line: FlowLine, facts: LiveFacts): Flowing {
  const known = line.device === undefined || facts.devices?.has(line.device) !== false;
  const { watts, along, colour } = READS[line.kind](line, facts);
  const pulse = railPulse(watts, facts.ceiling);
  const rests = { colour: SOLAR, share: 0, dur: pulse.dur };

  if (!known) return { ...rests, way: "hidden" };

  if (watts === undefined || Math.abs(watts) <= DEAD_BAND_W) return { ...rests, way: "rest" };

  const way = watts * along > 0 ? "forward" : "back";

  return { colour: colour(way), way, share: pulse.share, dur: pulse.dur };
}

/** The power the plant moves right now, as the 2D flow folds it into its remembered peak: so the
 * 3D scene's lines are drawn against the same ceiling when the 2D flow is not mounted. */
export function plantThroughput(values: LiveFacts["values"]): number {
  return throughputWatts(buildPowerGraph(flowReading(values, [], {})).segments);
}

/** The plant's devices by id; none while they cannot be read. */
export async function plantDevices(
  core: Readonly<Pick<Core, "devices">>,
): Promise<ReadonlySet<number> | undefined> {
  try {
    const read = await core.devices();

    return "problem" in read ? undefined : new Set(read.map((device) => device.id));
  } catch {
    return undefined;
  }
}
