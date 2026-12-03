// Move and Rotate on a canvas (#924): the gizmo is drawn as lines after the model, never as one of
// its meshes, and the value box takes a typed value, moves between its fields on Tab and closes
// on Esc. The controller's own cases are `transform.test.ts` and `values.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { handlesOf } from "../../../../../../packages/builder/src/editor/gizmo.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { press } from "./pointer.harness.ts";
import { keepOpening, onDesktop, played, watched } from "./canvas.harness.ts";

const wasm = await fetchWasm();

onDesktop();

/** A house round the origin, its flat roof 3 m up: the gizmo stands on it at (0, 3, 0.5). */
const HOUSE = {
  op: "drawRectangle",
  corners: [
    [-2, 2],
    [2, -1],
  ],
  eaveHeight: 3,
} as const;

const TOP = [0, 3, 0.5] as const;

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
});

test("the renderer draws the gizmo as lines after the model, a frame a change", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const drawn = watched();
  const lines = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");

  renderer.resize({ width: 400, height: 300 });
  renderer.show(done(openEngine(wasm).apply(HOUSE)));
  renderer.look({ camera: OPENING });
  played();
  drawn();

  // A frame that changes no mesh leaves the sun's shadow as it is: this is what each draws.
  lines.mockClear();
  renderer.look({ camera: OPENING });
  played();

  const plainFrame = drawn();
  const floor = lines.mock.calls.length;
  const handles = handlesOf("move", { centre: TOP }, OPENING);

  lines.mockClear();
  renderer.look({ camera: OPENING, handles });
  played();

  // Two arrows and the free drag, each one line draw; the model's meshes once each.
  expect(drawn()).toEqual(plainFrame);
  expect(lines.mock.calls.length).toBe(floor + 3);

  // Gone, the frame draws the floor alone.
  lines.mockClear();
  renderer.look({ camera: OPENING, handles: [] });
  played();

  expect(lines.mock.calls.length).toBe(floor);

  renderer.dispose();
});

/** The editor on the house, Dach offering Move, and where the gizmo stands on the page. */
async function mounted(store: Store): Promise<readonly [number, number]> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: [{ name: "dach", pickable: ["part"], modes: ["select", "move"] }],
    document: stored(),
    refusal: (code: string) => code,
  });
  await expect.element(page.getByRole("toolbar")).toBeVisible();

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const [x, y] = pixelOf(OPENING, canvas, TOP) ?? [0, 0];

  return [canvas.left + x, canvas.top + y];
}

test("in Move the value box takes its fields together on Enter, moves between them on Tab, closes on Esc", async () => {
  const kept: string[] = [];

  const top = await mounted({
    save: ({ document }) => {
      kept.push(document);

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  });

  // Picked, Move, then a press on the free drag that never moves: no step, the value box opens.
  await press("mouse", [top]);
  await userEvent.keyboard("m");
  await press("mouse", [top]);

  const box = page.getByRole("group", { name: "Werte" });
  const [distance, direction] = [box.getByRole("textbox").nth(0), box.getByRole("textbox").nth(1)];
  const unsaved = page.getByRole("status", { name: "Ungespeicherte Änderungen" });

  await expect.element(distance).toHaveValue("0,00");
  await expect.element(unsaved).not.toBeInTheDocument();

  await userEvent.click(distance);
  await userEvent.tab();

  expect(document.activeElement).toBe(direction.element());

  // 3 m due east, the direction typed first: leaving its field applies nothing.
  await userEvent.fill(direction, "90");
  await userEvent.click(distance);

  await expect.element(unsaved).not.toBeInTheDocument();

  await userEvent.fill(distance, "3");
  await userEvent.keyboard("{Enter}");

  await expect.element(unsaved).toBeVisible();
  await expect.element(distance).toHaveValue("3,00");

  await userEvent.keyboard("{Escape}");

  await expect.element(box).not.toBeInTheDocument();

  await userEvent.click(page.getByRole("button", { name: "Speichern", exact: true }));

  expect(kept[0]).toContain('"x":5.0,');
});
