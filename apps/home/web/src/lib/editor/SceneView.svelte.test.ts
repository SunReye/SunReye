// A stored scene shown read-only (#931): the editor's renderer draws the engine's document, a
// drag turns the camera unless it is locked, and nothing edits. Nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { SceneView } from "@sunreye/builder";
import { fetchWasm } from "@sunreye/builder/editor";
import { HOUSE } from "../live/live-scene.harness.ts";
import { playFrame, settle } from "../motion/clock.harness.ts";
import { watched } from "./canvas.harness.ts";
import { press } from "./pointer.harness.ts";

const wasm = await fetchWasm();

/** Where the test's browser keeps the view. */
const KEPT = "sunreye.test.view";

/** A drag across the canvas's middle. */
async function drag(): Promise<void> {
  const { left, top, width, height } = page
    .getByLabelText("Das Haus")
    .element()
    .getBoundingClientRect();

  const y = top + height / 2;

  await press(
    "mouse",
    Array.from({ length: 9 }, (_, step) => [left + width * 0.3 + step * 12, y]),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/** A scene without a building, as the engine saves it. */
const EMPTY = '{"version":1,"nextId":1,"scene":{"buildings":[]}}';

/** The draws a frame makes of `document`, once its view is on screen. */
async function drawsOf(document: string): Promise<number> {
  const drawn = watched();
  const onready = vi.fn<() => void>();
  const shown = await render(SceneView, { wasm, document, label: "Das Haus", kept: KEPT, onready });

  await settle(() => onready.mock.calls.length > 0);

  const { frames, meshes } = drawn();

  expect(onready).toHaveBeenCalledOnce();
  expect(frames).toBeGreaterThan(0);
  await shown.unmount();

  return meshes / frames;
}

test("the stored document's house is drawn, and the host is told once it shows", async () => {
  // An empty scene's frame draws the floor and whatever else the studio has; a house's its walls
  // and roof on top.
  const empty = await drawsOf(EMPTY);

  expect(await drawsOf(HOUSE)).toBeGreaterThan(empty);
});

test("a drag turns the camera and the view is kept; locked, it is the page's", async () => {
  const onready = vi.fn<() => void>();

  const shown = await render(SceneView, {
    wasm,
    document: HOUSE,
    label: "Das Haus",
    kept: KEPT,
    locked: true,
    onready,
  });

  await settle(() => onready.mock.calls.length > 0);

  const canvas = page.getByLabelText("Das Haus").element();

  expect(getComputedStyle(canvas).touchAction).toBe("pan-y");
  await drag();
  expect(localStorage.getItem(KEPT)).toBeNull();

  await shown.rerender({ locked: false });
  await settle(() => getComputedStyle(canvas).touchAction === "none");
  await drag();
  await settle(() => localStorage.getItem(KEPT) !== null);
});

/** One finger's touch event at `at`, or its lift where none is given. */
async function touch(
  type: "touchEnd" | "touchMove" | "touchStart",
  at?: readonly [number, number],
): Promise<void> {
  await cdp().send("Input.dispatchTouchEvent", {
    type,
    touchPoints: at === undefined ? [] : [{ x: at[0], y: at[1] }],
  });
}

test("a finger held before it drags still turns the camera: nothing here opens on a long press", async () => {
  const onready = vi.fn<() => void>();

  await render(SceneView, { wasm, document: HOUSE, label: "Das Haus", kept: KEPT, onready });
  await settle(() => onready.mock.calls.length > 0);

  const { left, top, width, height } = page
    .getByLabelText("Das Haus")
    .element()
    .getBoundingClientRect();

  const [x, y] = [left + width * 0.3, top + height / 2];

  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  await touch("touchStart", [x, y]);
  // Longer than the editor's long press.
  await vi.advanceTimersByTimeAsync(1000);
  vi.useRealTimers();

  for (const step of [1, 2, 3, 4, 5, 6, 7, 8]) {
    // oxlint-disable-next-line no-await-in-loop -- a finger moves one step at a time.
    await touch("touchMove", [x + step * 12, y]);
    playFrame();
  }

  await touch("touchEnd");
  await settle(() => localStorage.getItem(KEPT) !== null);
});

test("a document the engine does not read is a failure told to the host", async () => {
  const onerror = vi.fn<(reason: string) => void>();

  await render(SceneView, { wasm, document: "{}", label: "Das Haus", kept: KEPT, onerror });
  await settle(() => onerror.mock.calls.length > 0);

  expect(onerror).toHaveBeenCalledWith("failed");
});
