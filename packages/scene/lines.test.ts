// Flow lines through the typed wrapper (ADR 34, #984): carried by an answer and read whole. The
// engine's own cases are the crate's tests.

import { expect, test } from "bun:test";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

test("an answer carries the flow lines it changed, and the engine reads them all", () => {
  const engine = openEngine(instance.exports);
  engine.apply({
    op: "drawRectangle",
    corners: [
      [4, -3],
      [0, 0],
    ],
    eaveHeight: 2.5,
  });

  const answer = engine.apply({
    op: "add",
    object: { kind: "equipment", equipment: "inverter", device: 7 },
    place: { on: 1 },
  });

  if ("refused" in answer) throw new Error(answer.refused.code);

  const [line] = answer.lines;

  expect(answer.lines).toHaveLength(1);
  expect([line?.from, line?.to, line?.current]).toEqual([12, 0, "ac"]);
  expect(line?.points.length).toBeGreaterThan(2);
  expect(engine.lines()).toEqual(answer.lines);
});
