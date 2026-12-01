/// <reference types="bun" />
// The roof kinds' table (ADR 35 *Roof items*) says what the engine takes: each kind's Move,
// Rotate, Resize and Duplicate are tried on the real engine, and taken where the table says so.
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import {
  ROOF_KIND_LIST,
  ROOF_KINDS,
  type RoofKind,
} from "../../../../../../packages/builder/src/editor/roof-kinds.ts";
import { chimneyed, ROOF } from "./chimneys.harness.ts";
import { bench } from "./editor.harness.ts";
import { racked } from "./racks.harness.ts";
import { fielded, windowed } from "./roof-windows.harness.ts";

/** A house with one roof item of each kind, item 13. */
const DOCUMENTS: Record<RoofKind, () => string> = {
  roofChimney: chimneyed,
  roofWindow: windowed,
  existingPv: fielded,
  rackField: racked,
};

const id = ROOF.first;

/** An edit of each trait, small enough to leave the item on its face. */
const EDITS = {
  moves: { op: "move", ids: [id], offset: [0.2, 0] },
  turns: { op: "rotate", ids: [id], centre: [0, 2], angle: 10 },
  sizes: { op: "resize", id, handle: "width", value: 0.7 },
  copies: { op: "duplicate", ids: [id] },
} as const satisfies Record<string, Operation>;

/** Whether the engine takes `operation` on a roof item: anything but `wrong_kind`. */
function takes(document: string, operation: Operation): boolean {
  const answer = bench(document).engine.apply(operation);

  return !("refused" in answer) || answer.refused.code !== "wrong_kind";
}

test("each roof kind takes the edits its table says and is refused the others", () => {
  const traits = ["moves", "turns", "sizes", "copies"] as const satisfies (keyof typeof EDITS)[];

  for (const kind of ROOF_KIND_LIST) {
    const told = traits.map((trait) => [trait, ROOF_KINDS[kind][trait]]);
    const engine = traits.map((trait) => [trait, takes(DOCUMENTS[kind](), EDITS[trait])]);

    expect([kind, engine]).toEqual([kind, told]);
  }
});
