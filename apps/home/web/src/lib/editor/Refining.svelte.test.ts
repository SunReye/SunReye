// Ultra's refining burst in the editor (#939, ADR 20 Rendering quality): a real Move drag on a
// canvas, held still and then let go. The renderer's own cases are in `Look.svelte.test.ts`.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { quality } from "../../../../../../packages/builder/src/scene/quality.svelte.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";
import { fakeFrames, playFrame, realTimers } from "../motion/clock.harness.ts";
import { keepOpening, onDesktop } from "./canvas.harness.ts";

const wasm = await fetchWasm();

onDesktop();

afterEach(() => {
  realTimers();
  quality.choice = "auto";
  vi.restoreAllMocks();
});

/** A house round the origin, its flat roof 3 m up, where the Move gizmo stands. */
function stored(): string {
  const engine = openEngine(wasm);

  engine.apply({
    op: "drawRectangle",
    corners: [
      [-2, 2],
      [2, -1],
    ],
    eaveHeight: 3,
  });

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

const MOUSE = { button: "left", pointerType: "mouse", clickCount: 1 } as const;

/** The mouse at `x`, `y`: pressed, moved with the button down, or released. */
async function mouse(
  type: "mousePressed" | "mouseMoved" | "mouseReleased",
  [x, y]: readonly [number, number],
): Promise<void> {
  await cdp().send("Input.dispatchMouseEvent", { ...MOUSE, type, x, y, buttons: 1 });
  // The page takes a pointer event on its next frame.
  playFrame();
}

/** The editor on the house, its roof picked and Move on: where the gizmo stands on the page. */
async function moving(): Promise<readonly [number, number]> {
  keepOpening();
  await render(Editor, {
    wasm,
    store: { save: () => Promise.resolve({ appliesFrom: "", warnings: [] }) },
    filters: [{ name: "dach", pickable: ["part"], modes: ["select", "move"] }],
    document: stored(),
    refusal: (code: string) => code,
  });
  await expect.element(page.getByRole("toolbar")).toBeVisible();

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const [x, y] = pixelOf(OPENING, canvas, [0, 3, 0.5]) ?? [0, 0];
  const top = [canvas.left + x, canvas.top + y] as const;

  await mouse("mousePressed", top);
  await mouse("mouseReleased", top);
  await userEvent.keyboard("m");

  return top;
}

test("Ultra refines the picture a Move drag ends on, and nothing while the pointer holds still in it", async () => {
  quality.choice = "ultra";

  const [x, y] = await moving();

  // Frames and their times on the fake clock from here: each frame the test plays is drawn, and a
  // burst frame is judged by how long it took after its frame began.
  fakeFrames();
  await mouse("mousePressed", [x, y]);

  for (const east of [10, 20, 30]) {
    // oxlint-disable-next-line no-await-in-loop -- a pointer moves one step at a time.
    await mouse("mouseMoved", [x + east, y]);
  }

  // Held still: frames go by, and the picture the drag stands on is not refined.
  const refined = vi.spyOn(Studio.prototype, "refine");

  for (let frame = 0; frame < 40; frame++) playFrame();

  expect(refined).not.toHaveBeenCalled();

  await mouse("mouseReleased", [x + 30, y]);

  // The burst's frames, each once the GPU has drawn the last, until the studio has had its fill. A
  // frame is played only when one is asked for: the fake clock stands still while the GPU draws,
  // so no burst frame looks slow for a loaded machine.
  await expect
    .poll(() => {
      if (vi.getTimerCount() > 0) playFrame();

      // Its last frame answers that none is due.
      return refined.mock.results.at(-1)?.value === false;
    })
    .toBe(true);
  expect(refined.mock.calls.length).toBeGreaterThan(1);
});
