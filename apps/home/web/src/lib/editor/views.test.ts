/// <reference types="bun" />
// The editor's views (#908 *Cameras*, #927): preset views flown on the injected clock, the Plan
// camera turned by an edge's menu or north up, and the last view kept per browser. Asserted as
// camera state and where it shows the scene. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { bench, clickAt, named, pointer, saved, shownAt } from "./editor.harness.ts";

test("in Select a preset view is flown in about 600 ms on the clock, the short way round", () => {
  const { editor, later } = bench();

  editor.look("west");

  // Asked for, not yet flown: the host plays frames while the view says it flies.
  expect(editor.view.flying).toBe(true);
  expect(editor.view.camera).toEqual(OPENING);

  later(300);

  // Halfway, eased: from 45° down through north to 270°, not round by the south.
  expect(editor.view.camera.azimuth).toBeCloseTo(337.5, 2);
  expect(editor.view.camera.elevation).toBeCloseTo(OPENING.elevation / 2, 2);

  later(300);

  expect(editor.view.camera).toMatchObject({ azimuth: 270, elevation: 0 });
  expect(editor.view.camera.target).toEqual(OPENING.target);
  expect(editor.view.flying).toBe(false);

  const landed = editor.view;

  later(16);

  // Landed, a frame publishes nothing.
  expect(editor.view).toBe(landed);
});

test("in Select a drag takes the camera from a flight where it got to", () => {
  const { editor, later } = bench();

  editor.look("top");
  later(150);
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [400, 330]);

  const held = editor.view.camera;

  expect(editor.view.flying).toBe(false);

  later(600);

  expect(editor.view.camera).toBe(held);
  expect(held.elevation).toBeLessThan(90);
});

test("in Select the presets are the 3D camera's: north, east, south, west, top and isometric", () => {
  const { editor, later } = bench();
  const seen: [number, number][] = [];

  for (const preset of ["north", "east", "south", "west", "top", "isometric"] as const) {
    editor.look(preset);
    later(600);
    seen.push([Math.round(editor.view.camera.azimuth), Math.round(editor.view.camera.elevation)]);
  }

  // Seen from: north stands north of the house, looking south; top keeps its turn.
  expect(seen).toEqual([
    [180, 0],
    [90, 0],
    [0, 0],
    [270, 0],
    [270, 90],
    [45, 35],
  ]);
});

test("in Select the compass flies the 3D camera north up, keeping how steeply it looks down", () => {
  const { editor, later } = bench();

  editor.look("east");
  later(600);
  editor.look("northUp");
  later(600);

  // Stood south of the house, looking north: north is up the screen.
  expect(editor.view.camera.azimuth).toBe(0);
  expect(editor.view.camera.elevation).toBe(0);
  expect(editor.view.camera.target).toEqual(OPENING.target);
});

/** A detached house (10 × 8 m) turned 30° clockwise about its north-west corner at -5, -4. */
function turnedHouse(): string {
  const { engine } = bench();

  engine.apply({
    op: "placeTemplate",
    template: "detachedHouse",
    corner: [-5, -4],
    turn: 30,
  });

  return saved(engine);
}

/** Its north wall's ends: from the corner 10 m along the turned east. */
const NORTH_WALL = [
  [-5, 0, -4],
  [-5 + 10 * Math.cos(Math.PI / 6), 0, -4 + 10 * Math.sin(Math.PI / 6)],
] as const;

test("in Select an edge's menu in the Plan camera turns it until the edge lies level", () => {
  const { editor, calls, later } = bench(turnedHouse());

  const middle = [
    (NORTH_WALL[0][0] + NORTH_WALL[1][0]) / 2,
    0,
    (NORTH_WALL[0][2] + NORTH_WALL[1][2]) / 2,
  ] as const;

  // In 3D a right click on the house offers no edge.
  clickAt(editor, [-2.7, 3, 2], { button: 2 });

  expect(editor.view.selection).toHaveLength(1);

  expect(editor.view.menu?.items.map(({ action }) => action)).not.toContain("alignView");

  editor.look("plan");
  clickAt(editor, middle, { button: 2 });

  expect(editor.view.menu?.items.at(-1)).toEqual({ action: "alignView" });

  calls.length = 0;
  editor.act("alignView");
  later(600);

  // The smaller turn of the two that level it: 30° back, not 150° on.
  expect(editor.view.camera.azimuth).toBeCloseTo(330, 9);

  const [west, east] = NORTH_WALL.map((end) => shownAt(editor, end));

  expect(west?.[1]).toBeCloseTo(east?.[1] ?? 0, 6);
  expect(west?.[0]).toBeLessThan(east?.[0] ?? 0);
  // Turning reads nothing more: the edge's ends came with the menu.
  expect(named(calls)).toEqual([]);
  expect(editor.view.unsaved).toBe(false);

  editor.look("northUp");
  later(600);

  expect(editor.view.camera.azimuth).toBe(0);
});

test("in Select a right click on a roof face in the Plan camera levels the edge it rises from", () => {
  const { editor, later } = bench(turnedHouse());

  // 2 m in from the north wall's middle, on the roof face that rises from it: far from any edge.
  const inward = [-Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)] as const;

  const onRoof = [
    (NORTH_WALL[0][0] + NORTH_WALL[1][0]) / 2 + 2 * inward[0],
    0,
    (NORTH_WALL[0][2] + NORTH_WALL[1][2]) / 2 + 2 * inward[1],
  ] as const;

  editor.look("plan");
  clickAt(editor, onRoof, { button: 2 });

  expect(editor.view.menu?.items.at(-1)).toEqual({ action: "alignView" });

  editor.act("alignView");
  later(600);

  expect(editor.view.camera.azimuth).toBeCloseTo(330, 9);
});

/** A browser's keeping, counting what it was written. */
class Browser {
  writes = 0;
  #text: string | null;

  constructor(text: string | null = null) {
    this.#text = text;
  }

  readonly read = (): string | null => this.#text;

  readonly write = (text: string): void => {
    this.#text = text;
    this.writes += 1;
  };
}

test("in Select the last view is kept per browser, once the camera comes to rest", () => {
  const kept = new Browser();
  const { editor, later } = bench(undefined, { views: kept });

  editor.look("plan");
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [450, 300]);

  const writes = kept.writes;

  pointer(editor, "move", [500, 320]);

  // Not while a hand is on the camera.
  expect(kept.writes).toBe(writes);

  pointer(editor, "up", [500, 320]);

  const plan = editor.view.camera;

  editor.look("3d");
  editor.look("east");
  later(300);

  const mid = kept.writes;

  later(300);

  // Not mid-flight; once it lands.
  expect(mid).toBe(writes + 2);
  expect(kept.writes).toBe(mid + 1);

  const again = bench(undefined, { views: kept }).editor;

  expect(again.view.cameras["main"]).toEqual({ kind: "3d", camera: editor.view.camera });

  again.look("plan");

  expect(again.view.camera).toEqual(plan);
});

test("an editor opens on the opening camera where the browser kept nothing readable", () => {
  for (const text of [null, "{", '{"main":{"look":"3d","orbit":{"azimuth":"east"}}}'])
    expect(bench(undefined, { views: new Browser(text) }).editor.view.camera).toEqual(OPENING);
});
