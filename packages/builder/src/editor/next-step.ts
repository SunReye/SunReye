// The next step offered (ADR 31 *The next step is offered*, #1027): the one roof face selected
// offers Fill face while it holds no module, and auto-stringing while it holds modules in no
// string, in a chip over the canvas. Where the chip stands waits for the owner (ADR 31 *Open*):
// the simplest the ADR allows is its proposal, the row above the view bar, for the selected roof
// face alone, on the Modules level, where a face takes modules.
import type { Element, Engine } from "@sunreye/scene";
import { autoTargetsOf } from "./face-counts.ts";
import type { Level } from "./levels.ts";
import type { Offers } from "./offers.ts";
import type { Inspected } from "./picking.ts";
import { unwiredOf } from "./unwired.ts";
import { wireAuto, type WireAuto } from "./wire-actions.ts";

// The shell reads where modules lie with the next step (its import cap).
export { facesOf, type FaceCount } from "./face-counts.ts";

/** Fill face, or auto-stringing of how many modules. */
export type NextStep =
  | { readonly action: "fillFace" }
  | { readonly action: WireAuto; readonly modules: number };

/** What the one roof face of `inspected` offers next on `level`; none for anything else. */
export function nextOf(
  engine: Pick<Engine, "read">,
  {
    inspected,
    elements,
  }: { readonly inspected: readonly Inspected[]; readonly elements: readonly Element[] },
  fill: Offers["fill"],
  level: Level | undefined,
): NextStep | undefined {
  const [one, ...more] = inspected;

  if (level !== "modules" || one?.kind !== "face" || more.length > 0) return undefined;

  // Fill is offered where the filter lays modules; `clear` where the face holds some.
  if (fill !== undefined && !fill.clear) return { action: "fillFace" };

  const held = autoTargetsOf(engine, elements, unwiredOf(engine, elements)).find(
    ({ on, side, rackField }) => on === one.id && side === undefined && rackField === undefined,
  );

  return held === undefined ? undefined : { action: wireAuto(one.id), modules: held.modules };
}
