// A string's page (ADR 35 *The Strings level*, amended 2026-12-02, #1027): its cold open-circuit
// voltage against its input's maximum, as Wire's chip reads them (`fit`), and its modules in
// order, a run for each roof face, railing side or rack field they lie on in turn.
import type { Element, Engine, Id } from "@sunreye/scene";
import { autoTargetsOf, type FaceCount } from "./face-counts.ts";

/** Modules `from` to `to` of the string, from 1, on one roof face, railing side or rack field. */
export interface Run extends Pick<FaceCount, "on" | "side" | "rackField" | "number"> {
  readonly from: number;
  readonly to: number;
}

export interface StringPage {
  readonly id: Id;
  readonly coldVoltage?: number;
  /** Its inverter's maximum input voltage, where its limits are known. */
  readonly maxVoltage?: number;
  readonly runs: readonly Run[];
}

/** `modules` in order, a run for each place they lie on in turn. */
function runsOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  modules: readonly Id[],
): readonly Run[] {
  const runs: Run[] = [];

  for (const [at, module] of modules.entries()) {
    const [place] = autoTargetsOf(engine, elements, [module]);
    const last = runs.at(-1);

    if (place === undefined) continue;

    const { on, side, rackField, number } = place;

    if (last?.on === on && last.side === side && last.to === at)
      runs[runs.length - 1] = { ...last, to: at + 1 };
    else
      runs.push({
        from: at + 1,
        to: at + 1,
        on,
        number,
        ...(side !== undefined && { side }),
        ...(rackField !== undefined && { rackField }),
      });
  }

  return runs;
}

/** String `id`'s page, of its `modules`, as `engine` reads it. */
export function stringPageOf(
  engine: Pick<Engine, "read" | "fit">,
  elements: readonly Element[],
  id: Id,
  modules: readonly Id[],
): StringPage {
  const fit = engine.fit({ ids: [], into: id });
  const { coldVoltage, maxVoltage } = "refused" in fit ? {} : fit;

  return {
    id,
    ...(coldVoltage !== undefined && { coldVoltage }),
    ...(maxVoltage !== undefined && { maxVoltage }),
    runs: runsOf(engine, elements, modules),
  };
}
