/// <reference types="bun" />
// What stands on the ground, added from the Surroundings level's add list, takes the free ground
// nearest the screen's middle (ADR 35, #953): with a house filling the view, not inside it, and
// not on the one added before. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine under test, read in place. */
import { expect, test } from "bun:test";
import type { Engine } from "@sunreye/scene";
import { bench } from "./editor.harness.ts";

/** The box round what `ids` are drawn with, seen from above: least x and z, most x and z. */
function planBox(
  engine: Engine,
  ids: readonly number[],
): readonly [number, number, number, number] {
  const reading = engine.read(ids);

  if ("refused" in reading) throw new Error(reading.refused.code);

  const xs: number[] = [];
  const zs: number[] = [];

  for (const { positions } of reading.meshes.values())
    for (let i = 0; i + 2 < positions.length; i += 3) {
      xs.push(positions[i] ?? 0);
      zs.push(positions[i + 2] ?? 0);
    }

  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

/** Whether two boxes seen from above stand at least 20 cm apart. */
const clear = (
  [ax, az, aX, aZ]: readonly [number, number, number, number],
  [bx, bz, bX, bZ]: readonly [number, number, number, number],
): boolean => Math.max(bx - aX, ax - bX, bz - aZ, az - bZ) >= 0.2 - 1e-5;

test("in Select with a house filling the view, trees from the add list stand clear of it and of each other", () => {
  const { editor, engine } = bench();

  editor.act("template.detachedHouse");
  editor.act("level.surroundings");
  editor.act("add.broadleaf");

  const [first] = editor.view.selection;

  editor.act("level.surroundings");
  editor.act("add.broadleaf");

  const [second] = editor.view.selection;
  const house = planBox(engine, [1]);
  const trees = [first ?? 0, second ?? 0].map((id) => planBox(engine, [id]));

  expect(second).not.toBe(first);
  expect(trees.map((tree) => clear(tree, house))).toEqual([true, true]);
  expect(clear(trees[0] ?? house, trees[1] ?? house)).toBe(true);
});
