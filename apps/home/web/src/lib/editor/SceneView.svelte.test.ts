// A stored scene shown read-only (#931): the editor's renderer draws the engine's document, a
// drag turns the camera unless it is locked, and nothing edits. Nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { SceneView, type Pixel, type SceneObjects, type Vec3 } from "@sunreye/builder";
import { fetchWasm } from "@sunreye/builder/editor";
import { HOUSE, surroundedHouse, wiredHouse } from "../live/live-scene.harness.ts";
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

test("the scene tells the host its strings and equipment, each where its label hangs", async () => {
  const wired = wiredHouse(wasm);
  const onobjects = vi.fn<(found: SceneObjects) => void>();

  await render(SceneView, {
    wasm,
    document: wired.document,
    label: "Das Haus",
    kept: KEPT,
    onobjects,
  });
  await settle(() => onobjects.mock.calls.length > 0);

  const [found] = onobjects.mock.calls[0] ?? [];
  const by = (kind: string) => found?.objects.filter((object) => object.kind === kind);

  // A string at its modules' middle: over the south face, whose modules lie between x 2 and 4.4
  // and z 5.8 and 7.2.
  const [string] = by("string") ?? [];

  expect(string?.id).toBe(wired.string);
  expect(string?.at[0]).toBeGreaterThan(2);
  expect(string?.at[0]).toBeLessThan(4.4);
  expect(string?.at[1]).toBeGreaterThan(3);
  expect(string?.at[2]).toBeGreaterThan(5.8);
  expect(string?.at[2]).toBeLessThan(7.2);

  // An equipment object at the engine's anchor, 1 m above its building's highest point (7 m); one
  // on the ground at its own, 1 m above its top.
  const equipment = by("equipment") ?? [];
  const inverter = equipment.find((object) => object.device === wired.inverter.device);
  const battery = equipment.find((object) => object.device === wired.battery.device);

  expect(inverter).toMatchObject({ id: wired.inverter.id, equipment: "inverter" });
  expect(inverter?.at[1]).toBeCloseTo(8, 3);
  expect(battery).toMatchObject({ id: wired.battery.id, equipment: "battery" });
  expect(battery?.at[1]).toBeLessThan(3);

  // The grid object has no device; a car place its loadpoint's.
  expect(
    equipment.some((object) => object.equipment === "grid" && object.device === undefined),
  ).toBe(true);
  expect(by("car")).toMatchObject([{ id: wired.place.id, device: wired.place.device }]);
});

test("an equipment object of a device the plant lacks is not reported", async () => {
  const wired = wiredHouse(wasm);
  const onobjects = vi.fn<(found: SceneObjects) => void>();

  await render(SceneView, {
    wasm,
    document: wired.document,
    label: "Das Haus",
    kept: KEPT,
    plant: new Set([wired.inverter.device]),
    onobjects,
  });
  await settle(() => onobjects.mock.calls.length > 0);

  const devices = (onobjects.mock.calls[0]?.[0].objects ?? []).flatMap(({ kind, device }) =>
    kind === "string" || device === undefined ? [] : [device],
  );

  expect(devices).toEqual([wired.inverter.device]);
});

test("the scene says where a point lands on its canvas, again each time the camera moves", async () => {
  const onproject = vi.fn<(project: (at: Vec3) => Pixel | undefined) => void>();
  const onready = vi.fn<() => void>();

  await render(SceneView, {
    wasm,
    document: HOUSE,
    label: "Das Haus",
    kept: KEPT,
    onproject,
    onready,
  });
  await settle(() => onready.mock.calls.length > 0);

  const { width, height } = page.getByLabelText("Das Haus").element().getBoundingClientRect();
  const first = onproject.mock.calls.at(-1)?.[0]([0, 3, 0]);

  // The house's middle shows on the canvas.
  expect(first?.[0]).toBeGreaterThan(0);
  expect(first?.[0]).toBeLessThan(width);
  expect(first?.[1]).toBeGreaterThan(0);
  expect(first?.[1]).toBeLessThan(height);

  const told = onproject.mock.calls.length;

  await drag();
  await settle(() => onproject.mock.calls.length > told);

  expect(onproject.mock.calls.at(-1)?.[0]([0, 3, 0])).not.toEqual(first);
});

test("the house bounds exclude surrounding trees and unequipped neighbour buildings", async () => {
  const onobjects = vi.fn<(found: SceneObjects) => void>();

  await render(SceneView, {
    wasm,
    document: surroundedHouse(wasm),
    label: "Das Haus",
    kept: KEPT,
    onobjects,
  });
  await settle(() => onobjects.mock.calls.length > 0);

  const house = onobjects.mock.calls[0]?.[0].house ?? [];

  expect(house.length).toBeGreaterThan(0);

  const maxY = Math.max(...house.map(([, y]) => y));
  const maxX = Math.max(...house.map(([x]) => x));
  const minZ = Math.min(...house.map(([, , z]) => z));

  // The plant's Satteldach rises to 7 m around x in [0, 10], z in [0, 8] (plus overhangs);
  // neither the 15 m tree at z = -20 nor the bungalow at x = 25 may stretch its box.
  expect(maxY).toBeLessThan(8);
  expect(maxX).toBeLessThan(12);
  expect(minZ).toBeGreaterThan(-5);
});

test("in the Hero, the camera frames and orbits around the plant's house center, even with a drifted kept view", async () => {
  const drifted = { target: [40, 0, -30], azimuth: 45, elevation: 35, distance: 25 };

  localStorage.setItem(
    KEPT,
    JSON.stringify({
      main: { look: "3d", orbit: drifted, plan: { ...drifted, orthographic: true } },
    }),
  );

  const onproject = vi.fn<(project: (at: Vec3) => Pixel | undefined) => void>();
  const onready = vi.fn<() => void>();
  const props = { wasm, document: surroundedHouse(wasm), label: "Das Haus", kept: KEPT };

  await render(SceneView, { ...props, onproject, onready });
  await settle(() => onready.mock.calls.length > 0);

  const { width, height } = page.getByLabelText("Das Haus").element().getBoundingClientRect();

  const nearMiddle = () => {
    const at = onproject.mock.calls.at(-1)?.[0]([5, 3.5, 4]);

    expect(Math.abs((at?.[0] ?? 0) - width / 2)).toBeLessThan(width * 0.1);
    expect(Math.abs((at?.[1] ?? 0) - height / 2)).toBeLessThan(height * 0.1);
  };

  nearMiddle();
  await drag();
  await settle(() => localStorage.getItem(KEPT) !== null);
  nearMiddle();
});
