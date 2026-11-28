// The label layer over the canvas (#908 *Labels*, #942): a label for each selected object, over
// the model, in rows where none overlaps another and none leaves the canvas. The places and the
// 16 px rule are the controller's (`labels.test.ts`), the rows' `label-rows.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a DOM rect and a found element, read only. */
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { settle } from "../motion/clock.harness.ts";
import { onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

afterEach(() => {
  localStorage.clear();
});

/** Seen from the south: the dormers' tops lie side by side on the screen, a few pixels apart. */
const SOUTH = { ...OPENING, azimuth: 0, elevation: 20 };

/** The browser kept the one canvas's view at `SOUTH`: the editor opens there, framing nothing. */
function keepSouth(): void {
  localStorage.setItem(
    "sunreye.editor.views.one",
    JSON.stringify({
      main: { look: "3d", orbit: SOUTH, plan: { ...SOUTH, elevation: 90, orthographic: true } },
    }),
  );
}

/** A gabled house round the origin, 10 m by 8 m, its south face 11, and two Schleppgauben on it
 * side by side, 2.2 m apart: their labels' objects lie a few pixels apart. */
function dormered(): string {
  const engine = openEngine(wasm);

  const operations: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [-5, -4],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 6,
    },
    ...[-1.1, 1.1].map((x): Operation => ({
      op: "placeDormer",
      dormer: "schleppgaube",
      face: 11,
      middle: [x, 2],
      width: 2,
      depth: 1.5,
    })),
  ];

  for (const operation of operations) {
    const answer = engine.apply(operation);

    if ("refused" in answer) throw new TypeError(answer.refused.code);
  }

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** A left click at `place` of the scene, seen from the south, Shift held where `adding`. */
async function clickOn(place: readonly [number, number, number], adding: boolean): Promise<void> {
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const [x, y] = pixelOf(SOUTH, canvas, place) ?? [0, 0];

  const mouse = {
    button: "left",
    clickCount: 1,
    x: canvas.left + x,
    y: canvas.top + y,
    modifiers: adding ? 8 : 0,
  } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...mouse, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...mouse, type: "mouseReleased" });
}

const overlap = (a: DOMRect, b: DOMRect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const within = (inner: DOMRect, outer: DOMRect): boolean =>
  inner.left >= outer.left &&
  inner.right <= outer.right &&
  inner.top >= outer.top &&
  inner.bottom <= outer.bottom;

test("each selected object has a label over the canvas, none overlapping another", async () => {
  keepSouth();
  await render(Editor, {
    wasm,
    store: { save: () => Promise.reject(new TypeError("not saved")) },
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: dormered(),
  });
  await settle(() => page.getByRole("toolbar").query() !== null);

  const labels = page.getByRole("list", { name: "Beschriftungen" }).getByRole("listitem");

  await expect.poll(() => labels.all()).toHaveLength(0);

  // Both dormers' roofs, and the house's beside them.
  await clickOn([-1.1, 4.6, 2], false);
  await clickOn([1.1, 4.6, 2], true);
  await clickOn([-3.5, 4.5, 2], true);

  await expect.poll(() => labels.all()).toHaveLength(3);

  expect(labels.elements().map((label) => label.textContent)).toEqual([
    expect.stringContaining("Baukörper"),
    expect.stringContaining("Baukörper"),
    expect.stringContaining("Baukörper"),
  ]);

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const boxes = labels.elements().map((label) => label.getBoundingClientRect());

  for (const [i, box] of boxes.entries()) {
    expect(within(box, canvas)).toBe(true);

    for (const other of boxes.slice(i + 1)) expect(overlap(box, other)).toBe(false);
  }

  // Nothing selected: no label.
  await clickOn([7, 0, 7], false);
  await expect.poll(() => labels.all()).toHaveLength(0);
});
