// The editor on a canvas (#908, #922): three.js draws the meshes the engine answers, each in
// place of the one of its id, and draws again only on a change; a building drawn by real pointers
// is saved through the store. The controller's own cases are `editor.test.ts`; nothing here
// judges a pixel.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Engine, type Refused } from "@sunreye/scene";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { press } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { idsOf, onCanvas, onDesktop, played, watched } from "./canvas.harness.ts";

const wasm = await fetchWasm();

onDesktop();

const HOUSE = {
  op: "drawRectangle",
  corners: [
    [-2, 2],
    [2, -1],
  ],
  eaveHeight: 3,
} as const;

/** What the engine answered; a refusal fails the test. */
function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A house drawn from two corners, as the core stores it: four walls and a roof. */
function stored(): string {
  const engine = openEngine(wasm);

  done(engine.apply(HOUSE));

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** A store that keeps every Save at once. */
function keeping(): Store & { readonly kept: string[] } {
  const kept: string[] = [];

  return {
    kept,
    save: ({ document }) => {
      kept.push(document);

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  // The views are kept per browser (#927): each test opens on the opening camera.
  localStorage.clear();
});

test("the renderer draws each answered mesh in place of the one of its id, a frame a change", () => {
  const canvas = document.createElement("canvas");
  const renderer = new Renderer(canvas);
  const engine: Engine = openEngine(wasm);
  const drawn = watched();

  renderer.resize({ width: 400, height: 300 });
  renderer.look({ camera: OPENING });
  played();

  // An empty scene: one frame, drawing the floor and whatever else the studio has.
  const empty = drawn();

  expect(empty.frames).toBe(1);

  const house = done(engine.apply(HOUSE));

  renderer.show(house);
  played();

  // The grid object is drawn in two runs (a frame and a leaf, ADR 34), each a draw of its own,
  // so a house of four walls and a roof is seven draws in each pass of the frame.
  const seven = drawn();
  const each = (seven.meshes - empty.meshes) / 7;

  expect(seven.frames).toBe(1);
  expect(each).toBeGreaterThanOrEqual(1);
  expect(Number.isInteger(each)).toBe(true);

  // Moved, still in view, every mesh is answered again: drawn in place of itself, not beside.
  renderer.show(done(engine.apply({ op: "move", ids: idsOf(engine, "building"), offset: [7, 0] })));
  renderer.show(done(engine.apply({ ...HOUSE, eaveHeight: 2.5 })));
  played();

  // Two answers before a frame are one frame: the grid's two draws, the moved house and the new
  // one, five each.
  expect(drawn()).toEqual({ frames: 1, meshes: empty.meshes + 12 * each });

  renderer.show(done(engine.undo()));
  played();

  // The undone house's meshes went with its ids.
  expect(drawn()).toEqual({ frames: 1, meshes: seven.meshes });

  played();

  expect(drawn()).toEqual({ frames: 0, meshes: 0 });

  renderer.dispose();
});

test("the renderer outlines the selection over the model and what is hovered, a frame a change", () => {
  const canvas = document.createElement("canvas");
  const renderer = new Renderer(canvas);
  const engine: Engine = openEngine(wasm);
  const drawn = watched();
  const lines = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");
  const house = done(engine.apply(HOUSE));
  const walls = idsOf(engine, "edge");
  const roof = idsOf(engine, "face");

  renderer.resize({ width: 400, height: 300 });
  renderer.show(house);
  renderer.look({ camera: OPENING, outline: { selected: [], hovered: [] } });
  played();
  drawn();

  // A frame without a model change leaves the sun's shadow as it is: this is what each draws.
  lines.mockClear();
  renderer.look({ camera: OPENING, outline: { selected: [], hovered: [] } });
  played();

  const plain = drawn();

  // The floor alone is drawn without an index.
  const floor = lines.mock.calls.length;

  lines.mockClear();
  renderer.look({ camera: OPENING, outline: { selected: walls, hovered: roof } });
  played();

  // The meshes once each, and an outline over each of the four walls and the roof.
  expect(drawn()).toEqual(plain);
  expect(lines.mock.calls.length).toBe(floor + 5);

  lines.mockClear();
  renderer.look({ camera: OPENING, outline: { selected: walls, hovered: [] } });
  played();

  expect(drawn()).toEqual(plain);
  expect(lines.mock.calls.length).toBe(floor + 4);

  renderer.dispose();
});

const refusal = (code: string): string => code;

/** One filter, Dach's modes so far. */
const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;

test("the canvas draws the stored document and draws again only on a change", async () => {
  const drawn = watched();

  await render(Editor, {
    wasm,
    store: keeping(),
    filters: FILTERS,
    document: stored(),
    refusal,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  expect(drawn().frames).toBeGreaterThan(0);

  played();

  // Nothing changed: nothing is drawn.
  expect(drawn()).toEqual({ frames: 0, meshes: 0 });

  // In Select a drag orbits: the camera changed, so the house is drawn again.
  await press("mouse", [onCanvas(0.5, 0.5), onCanvas(0.6, 0.5)]);
  played();

  const turned = drawn();

  expect(turned.frames).toBeGreaterThan(0);

  // Each frame draws the house's meshes, not the floor alone.
  expect(turned.meshes / turned.frames).toBeGreaterThan(5);

  played();

  expect(drawn()).toEqual({ frames: 0, meshes: 0 });
});

test("a building drawn in Rectangle with real pointers shows the dot until Save keeps it", async () => {
  const drawn = watched();
  const store = keeping();

  await render(Editor, { wasm, store, filters: FILTERS, document: stored(), refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  drawn();

  // The stored house alone, in a frame that changes no mesh.
  await press("mouse", [onCanvas(0.5, 0.5), onCanvas(0.52, 0.5)]);
  played();

  const one = drawn();

  await expect.element(page.getByRole("status")).not.toBeInTheDocument();

  await userEvent.keyboard("b");

  await expect
    .element(page.getByRole("button", { name: "Rechteck" }))
    .toHaveAttribute("aria-pressed", "true");

  // Two corners on the ground in front of the house.
  await press("mouse", [onCanvas(0.3, 0.8)]);
  await press("mouse", [onCanvas(0.45, 0.9)]);
  played();
  drawn();

  await expect.element(page.getByRole("status")).toBeVisible();

  // One more change, the mode's: its frame draws both houses.
  await userEvent.keyboard("{Escape}");
  played();

  const both = drawn();

  expect(both.frames).toBe(1);
  // The frame draws every mesh of the stored house and the new one: more than the first did.
  expect(both.meshes).toBeGreaterThan(one.meshes / one.frames);

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  await expect.element(page.getByRole("status")).not.toBeInTheDocument();
  expect(store.kept).toHaveLength(1);
  expect(store.kept[0]).toContain('"buildings":[{"id":1,');
  expect(store.kept[0]).toContain('{"id":12,');
});

test("a right click on the house opens the menu beside it, and Delete there removes it", async () => {
  const drawn = watched();
  const store = keeping();

  await render(Editor, { wasm, store, filters: FILTERS, document: stored(), refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  // The house stands in the middle of the opening view.
  const [x, y] = onCanvas(0.5, 0.5);
  const right = { button: "right", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...right, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...right, type: "mouseReleased" });

  const menu = page.getByRole("menu", { name: "Kontextmenü" });

  await expect.element(menu).toBeVisible();
  expect(menu.element().getBoundingClientRect().left).toBeCloseTo(x, 0);

  await userEvent.click(menu.getByRole("menuitem", { name: "Löschen" }));
  played();

  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(page.getByRole("status")).toBeVisible();
  drawn();

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  expect(store.kept).toEqual(['{"version":1,"nextId":12,"scene":{"buildings":[]}}']);
});

test("a refused step is named in the bar", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, document: stored(), refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  await userEvent.keyboard("{Control>}y{/Control}");

  await expect.element(page.getByText("Nichts zu wiederholen.")).toBeVisible();
});
