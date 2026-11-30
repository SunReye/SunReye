/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// Wire drawn (ADR 35 *Strings: Wire mode*, #960): every string's modules tinted in its colour and
// its wiring order a line through their middles from a start marker, modules in no string grey;
// the modules to wire outlined, with their own line. Outside Wire nothing of it is drawn.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { Color, Line, type Object3D } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { runsOf, WireDraw } from "../../../../../../packages/builder/src/editor/wire-draw.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

const GREEN = new Color(0x00ff00);

/** A model of a row of three modules, 15 to 17, with 16 and 15 wired in that order into string
 * 18, and what draws its wiring, every string green. */
function wired() {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [ROOF, TYPED, row([2, 6.5], [4.4, 6.5])])
    model.show(done(engine.apply(operation)));

  model.show(done(engine.apply({ op: "wire", ids: [16, 15], into: "new" })));

  return { engine, model, wires: new WireDraw(model.modules, () => GREEN) };
}

const TO_WIRE = [17, 15];

const STRINGS = [{ colour: "var(--chart-1)", values: { modules: [16, 15] } }];

function colourOf(model: Model, index: number): string {
  const seen = new Color();

  model.modules.mesh.getColorAt(index, seen);

  return seen.getHexString();
}

const isLine = (object: Object3D | undefined): object is Line => object instanceof Line;

/** The corners of line `line`, each x, y and z to the centimetre. */
function cornersOf(line: Object3D | undefined): number[][] {
  const at = isLine(line) ? line.geometry.getAttribute("position") : undefined;

  return Array.from({ length: at?.count ?? 0 }, (_, index) =>
    [at?.getX(index) ?? 0, at?.getY(index) ?? 0, at?.getZ(index) ?? 0].map(
      (value) => Math.round(value * 100) / 100,
    ),
  );
}

const named = (wires: WireDraw, name: string): Object3D[] =>
  wires.group.children.filter((child) => child.name === name);

test("in Wire a string's modules are tinted in its colour and those in no string are grey", () => {
  const { model, wires } = wired();
  const panel = colourOf(model, 0);

  wires.draw(STRINGS, []);

  expect([0, 1, 2].map((index) => colourOf(model, index))).toEqual(["00ff00", "00ff00", "6b7280"]);

  // Outside Wire they are the panels they were.
  wires.draw(undefined, []);

  expect([0, 1, 2].map((index) => colourOf(model, index))).toEqual([panel, panel, panel]);
  expect(wires.group.children).toEqual([]);
});

test("in Wire a string's wiring order is a line through its modules' middles from a start marker", () => {
  const { wires } = wired();

  wires.draw(STRINGS, []);

  const [line] = named(wires, "order");
  const [marker] = named(wires, "start");

  // Module 16's middle, then module 15's: 1.154 m west of it, on the same height of the roof.
  expect(cornersOf(line)).toEqual([
    [3.15, 4.55, 6.53],
    [2, 4.55, 6.53],
  ]);
  expect(marker?.position.toArray().map((value) => Math.round(value * 100) / 100)).toEqual([
    3.15, 4.55, 6.53,
  ]);
});

test("in Wire the modules to wire are outlined, with a line in their order from a start marker", () => {
  const { wires } = wired();

  wires.draw(STRINGS, TO_WIRE);

  expect(named(wires, "outline")).toHaveLength(2);
  expect(cornersOf(named(wires, "order")[1])).toEqual([
    [4.3, 4.55, 6.53],
    [2, 4.55, 6.53],
  ]);
  expect(named(wires, "start")).toHaveLength(2);

  // Drawn again with what it drew, it draws nothing anew.
  const [drawn] = wires.group.children;

  wires.draw(STRINGS, TO_WIRE);

  expect(wires.group.children[0]).toBe(drawn);
});

test("in Wire the lines follow a module an answer moved", () => {
  const { engine, model, wires } = wired();

  wires.draw(STRINGS, []);
  model.show(done(engine.apply({ op: "move", ids: [15], offset: [0, -1.5] })));
  wires.trace();

  expect(cornersOf(named(wires, "order")[0])[1]).toEqual([2, 6.05, 5.03]);
});

test("in Wire what is drawn stays while the same strings and modules to wire are shown again", () => {
  const { wires } = wired();

  wires.draw(STRINGS, []);

  const [drawn] = wires.group.children;

  // Each view state brings its own empty list.
  wires.draw(STRINGS, []);
  wires.draw(STRINGS, []);

  expect(wires.group.children[0]).toBe(drawn);
});

test("outside Wire neither a view state nor an answer colours the modules again", () => {
  const { model, wires } = wired();

  wires.draw(undefined, []);

  const coloured = model.modules.mesh.instanceColor?.version;

  wires.draw(undefined, []);
  wires.trace();

  expect(model.modules.mesh.instanceColor?.version).toBe(coloured);
});

test("in Wire an AC circuit's micro-inverters' modules are tinted in its colour and its order drawn, the same list while the same", () => {
  const { model, wires } = wired();
  const wiring = { strings: [], circuits: [{ colour: "var(--chart-2)", modules: [17, 15] }] };
  const runs = runsOf(wiring);

  expect(runsOf(wiring)).toBe(runs);

  wires.draw(runs, []);

  expect([0, 1, 2].map((index) => colourOf(model, index))).toEqual(["00ff00", "6b7280", "00ff00"]);
  expect(cornersOf(named(wires, "order")[0])).toEqual([
    [4.3, 4.55, 6.53],
    [2, 4.55, 6.53],
  ]);
});
