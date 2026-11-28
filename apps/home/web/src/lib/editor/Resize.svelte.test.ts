// Resize and Edit shape on a canvas (#925): their handles are drawn after the model as dots and
// lines, never as one of its meshes, and Resize's value box names the house's length and takes a
// typed one. The controller's own cases are `resize.test.ts` and `edit-shape.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Handle } from "../../../../../../packages/builder/src/editor/gizmo.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { press } from "./pointer.harness.ts";
import { keepOpening, onDesktop, played, watched } from "./canvas.harness.ts";

const wasm = await fetchWasm();

onDesktop();

/** A house round the origin, 4 m long and 3 m wide, its flat roof 3 m up: building 1, its east
 * wall over edge 8, whose handle stands on the eaves at (2, 3, 0.5). */
const HOUSE = {
  op: "drawRectangle",
  corners: [
    [-2, 2],
    [2, -1],
  ],
  eaveHeight: 3,
} as const;

const TOP = [0, 3, 0.5] as const;
const EAST = [2, 3, 0.5] as const;

/** A handle of each kind that is drawn for Resize and Edit shape: three dots and a line. */
const HANDLES: readonly Handle[] = [
  { handle: "edge", id: 8, building: 1, at: EAST, outward: [1, 0, 0], length: 4 },
  { handle: "eaveHeight", id: 2, building: 1, at: TOP, height: 3 },
  { handle: "line", id: 8, ends: [4, 5], from: [2, 3, 2], to: [2, 3, -1] },
  { handle: "point", id: 4, at: [2, 3, 2] },
];

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

function stored(): string {
  const engine = openEngine(wasm);

  done(engine.apply(HOUSE));

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

test("the renderer draws Resize's and Edit shape's handles as dots and lines after the model", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const drawn = watched();
  const plain = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");

  renderer.resize({ width: 400, height: 300 });
  renderer.show(done(openEngine(wasm).apply(HOUSE)));
  renderer.look({ camera: OPENING });
  played();
  drawn();

  // A frame that changes no mesh leaves the sun's shadow as it is: this is what each draws.
  plain.mockClear();
  renderer.look({ camera: OPENING });
  played();

  const plainFrame = drawn();
  const floor = plain.mock.calls.length;

  plain.mockClear();
  renderer.look({ camera: OPENING, handles: HANDLES, picked: 4 });
  played();

  // Each handle one draw without an index; the model's meshes once each.
  expect(drawn()).toEqual(plainFrame);
  expect(plain.mock.calls.length).toBe(floor + HANDLES.length);

  // The same handles again draw nothing.
  renderer.look({ camera: OPENING, handles: HANDLES, picked: 4 });
  played();

  expect(drawn().frames).toBeLessThanOrEqual(1);

  renderer.dispose();
});

/** The editor on the house, Dach offering Resize; answers where a place in the scene is on the
 * page. Each Save's document is told to `keep`. */
async function mounted(
  keep: (document: string) => void,
): Promise<(place: readonly [number, number, number]) => [number, number]> {
  const store: Store = {
    save: ({ document }) => {
      keep(document);

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };

  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: [{ name: "dach", pickable: ["part"], modes: ["select", "resize"] }],
    document: stored(),
    refusal: (code: string) => code,
  });
  await expect.element(page.getByRole("toolbar")).toBeVisible();

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();

  return (place) => {
    const [x, y] = pixelOf(OPENING, canvas, place) ?? [0, 0];

    return [canvas.left + x, canvas.top + y];
  };
}

test("in Resize the value box names the house's length and a typed one moves the wall", async () => {
  const kept: string[] = [];

  const on = await mounted((document) => {
    kept.push(document);
  });

  // Picked, Resize, then a press on the east wall's handle that never moves: the box opens.
  await press("mouse", [on(TOP)]);
  await userEvent.keyboard("s");
  await expect
    .element(page.getByRole("button", { name: "Größe" }))
    .toHaveAttribute("aria-pressed", "true");
  await press("mouse", [on(EAST)]);

  const box = page.getByRole("group", { name: "Werte" });
  const length = box.getByRole("textbox");

  await expect.element(box).toHaveTextContent("Länge m");
  await expect.element(length).toHaveValue("4.00");

  await userEvent.fill(length, "5");
  await userEvent.keyboard("{Enter}");

  await expect.element(length).toHaveValue("5.00");
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  // The east wall's corners went from x = 2 to x = 3.
  expect(kept[0]).toContain('"x":3.0,');
});
