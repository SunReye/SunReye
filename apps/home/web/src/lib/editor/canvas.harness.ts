// Shared by the editor's component tests: what its canvas drew, counted on WebGL's own calls, and
// where a pointer lands on it, and the level switcher a test chooses a level on.
import { afterEach, beforeEach, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Engine, type Id, type Refused } from "@sunreye/scene";
import {
  OPENING,
  pixelOf,
  type Vec3,
} from "../../../../../../packages/builder/src/editor/camera.ts";
import { Composer } from "../../../../../../packages/builder/src/scene/composer.ts";
import { playFrame, settle } from "../motion/clock.harness.ts";

/** The frames drawn and the indexed draws they made since it was last asked: the studio's
 * composer renders once for each frame, and a frame draws each of the engine's meshes in each of
 * its passes (the sun's shadow, the occlusion's normals, the picture), so a frame's draws are the
 * same however often it is drawn, and grow with the meshes. */
export function watched(): () => { frames: number; meshes: number } {
  const frames = vi.spyOn(Composer.prototype, "render");
  const draws = vi.spyOn(WebGL2RenderingContext.prototype, "drawElements");

  return () => {
    const seen = { frames: frames.mock.calls.length, meshes: draws.mock.calls.length };

    frames.mockClear();
    draws.mockClear();

    return seen;
  };
}

/** The frame a change asked for, and five more for a draw nothing asked for to show itself. */
export function played(): void {
  for (let i = 0; i < 6; i++) playFrame();
}

/** A point of the editor's canvas in page pixels, by its share of the canvas's width and height. */
export function onCanvas(across: number, down: number): [number, number] {
  const { left, top, width, height } = page
    .getByLabelText("Gebäude-Editor")
    .element()
    .getBoundingClientRect();

  return [left + across * width, top + down * height];
}

/** Where scene point `point` shows on the page, the canvas seen through `OPENING`. */
export function onPage(point: Vec3): [number, number] {
  const { left, top, width, height } = page
    .getByLabelText("Gebäude-Editor")
    .element()
    .getBoundingClientRect();

  const [x = 0, y = 0] = pixelOf(OPENING, { width, height }, point) ?? [];

  return [left + x, top + y];
}

/** Runs the file's tests on a landscape laptop screen: the inspector a column beside the canvas.
 * The page's 414 px width is a phone's, where it is a sheet that peeks (#929); the tab's viewport
 * goes back after each test, as the next file starts on it. */
export function onDesktop(): void {
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });
  afterEach(async () => {
    await page.viewport(414, 896);
  });
}

/** The browser kept the one canvas's view at the opening camera: the editor opens there and does
 * not frame the house, so a test aims at the scene through `OPENING`. Cleared after the test. */
export function keepOpening(): void {
  localStorage.setItem(
    "sunreye.editor.views.one",
    JSON.stringify({
      main: {
        look: "3d",
        orbit: OPENING,
        plan: { ...OPENING, azimuth: 0, elevation: 90, orthographic: true },
      },
    }),
  );
  onTestFinished(() => {
    localStorage.removeItem("sunreye.editor.views.one");
  });
}

/** The ids of the engine's elements of `kind`: the grid object is the first an answer creates, so
 * a house's ids are not found by their place in it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the engine is a handle.
export const idsOf = (engine: Engine, kind: string): Id[] =>
  engine
    .elements()
    .filter((element) => element.kind === kind)
    .map(({ id }) => id);

/** Chooses level `name` on the level switcher: its segmented control where the canvas is wide, its
 * select button where it is narrow (ADR 35 *Layout*, #1019). */
export async function chooseLevel(name: string): Promise<void> {
  const radio = page.getByRole("radio", { name, exact: true });

  if (radio.query() !== null) {
    await userEvent.click(radio);

    return;
  }

  await userEvent.click(page.getByRole("button", { name: "Ebenen" }));
  await userEvent.click(page.getByRole("menuitemradio", { name, exact: true }));
  // The menu leaves on a frame; until it has, its scroll lock holds the page's pointer events.
  await settle(() => page.getByRole("menu").query() === null);
}

export const wasm = await fetchWasm();

export const RECTANGLE_HOUSE = {
  op: "drawRectangle",
  corners: [
    [-2, 2],
    [2, -1],
  ],
  eaveHeight: 3,
} as const;

/** What the engine answered; a refusal fails the test. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer is the engine's.
export function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A house drawn from two corners, as the core stores it: four walls and a roof. */
export function stored(): string {
  const engine = openEngine(wasm);

  done(engine.apply(RECTANGLE_HOUSE));

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** A store that keeps every Save at once. */
export function keeping(): Store & { readonly kept: string[] } {
  const kept: string[] = [];

  return {
    kept,
    save: ({ document }) => {
      kept.push(document);

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };
}

// Where the zones' overlays stand (ADR 35 *Zones*), by their boxes on the page.

/** Whether the boxes of `a` and `b` overlap. */
export function overlap(a: Element, b: Element): boolean {
  const [x, y] = [a.getBoundingClientRect(), b.getBoundingClientRect()];

  return x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
}

/** Whether `upper` stands wholly above `lower`. */
export function above(upper: Element, lower: Element): boolean {
  return upper.getBoundingClientRect().bottom <= lower.getBoundingClientRect().top;
}

/** The middle of `element`'s box, across and down the page. */
export function middleOf(element: Element): [number, number] {
  const { left, top, width, height } = element.getBoundingClientRect();

  return [left + width / 2, top + height / 2];
}

/** Adds `name` from the open page's or list's "＋" menu. */
export async function plusAdd(name: string): Promise<void> {
  await userEvent.click(page.getByRole("button", { name: "Hier hinzufügen", exact: true }).first());
  await userEvent.click(page.getByRole("menuitem", { name, exact: true }));
}

/** Picks the house from the Buildings list, and adds `name` from its page's "＋". */
export async function addOnHouse(name: string): Promise<void> {
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }).first());
  await plusAdd(name);
}
