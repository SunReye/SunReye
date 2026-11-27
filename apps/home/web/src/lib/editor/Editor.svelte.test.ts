// The editor on a canvas (#908, #922): three.js draws the meshes the engine answers, each in
// place of the one of its id, and draws again only on a change; a building drawn by real pointers
// is saved through the store. The controller's own cases are `editor.test.ts`; nothing here
// judges a pixel.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Engine, type Refused } from "@sunreye/scene";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { press } from "../builder/pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { onCanvas, played, watched } from "./canvas.harness.ts";

const wasm = await fetchWasm();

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

      return Promise.resolve("kept");
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("the renderer draws each answered mesh in place of the one of its id, a frame a change", () => {
  const canvas = document.createElement("canvas");
  const renderer = new Renderer(canvas);
  const engine: Engine = openEngine(wasm);
  const drawn = watched();

  renderer.resize({ width: 400, height: 300 }, 1);
  renderer.look({ camera: OPENING });
  played();

  // An empty scene: one frame, and no mesh.
  expect(drawn()).toEqual({ frames: 1, meshes: 0 });

  const house = done(engine.apply(HOUSE));

  renderer.show(house);
  played();

  // Four walls and a roof.
  expect(drawn()).toEqual({ frames: 1, meshes: 5 });

  // Moved, still in view, every mesh is answered again: drawn in place of itself, not beside.
  renderer.show(done(engine.apply({ op: "move", ids: [house.created[0] ?? 0], offset: [7, 0] })));
  renderer.show(done(engine.apply({ ...HOUSE, eaveHeight: 2.5 })));
  played();

  // Two answers before a frame are one frame: the moved house and the new one.
  expect(drawn()).toEqual({ frames: 1, meshes: 10 });

  renderer.show(done(engine.undo()));
  played();

  // The undone house's meshes went with its ids.
  expect(drawn()).toEqual({ frames: 1, meshes: 5 });

  played();

  expect(drawn()).toEqual({ frames: 0, meshes: 0 });

  renderer.dispose();
});

const refusal = (code: string): string => code;

test("the canvas draws the stored document and draws again only on a change", async () => {
  const drawn = watched();

  await render(Editor, { wasm, store: keeping(), document: stored(), refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  expect(drawn().meshes % 5).toBe(0);

  played();

  // Nothing changed: nothing is drawn.
  expect(drawn()).toEqual({ frames: 0, meshes: 0 });

  // In Select a drag orbits: the camera changed, so the house is drawn again.
  await press("mouse", [onCanvas(0.5, 0.5), onCanvas(0.6, 0.5)]);
  played();

  const turned = drawn();

  expect(turned.frames).toBeGreaterThan(0);
  expect(turned.meshes).toBe(5 * turned.frames);

  played();

  expect(drawn()).toEqual({ frames: 0, meshes: 0 });
});

test("a building drawn in Rectangle with real pointers shows the dot until Save keeps it", async () => {
  const drawn = watched();
  const store = keeping();

  await render(Editor, { wasm, store, document: stored(), refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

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

  expect(drawn()).toEqual({ frames: 1, meshes: 10 });

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  await expect.element(page.getByRole("status")).not.toBeInTheDocument();
  expect(store.kept).toHaveLength(1);
  expect(store.kept[0]).toContain('"buildings":[{"id":1,');
  expect(store.kept[0]).toContain('{"id":12,');
});
