// The editor under a finger (#908, #929): the mode bar's Snap and Mehrfach toggles at its foot, and
// a held finger that stands for the right click, its menu opening once the host's ticks reach the
// long press on a clock the test holds. The page is a phone's, with touch emulated: this file has
// a tab of its own (touch-tests.ts).
import "../../app.css";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { keepOpening } from "./canvas.harness.ts";
import { tap } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

const keeping: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] }),
};

/** A house standing, as the core stores it. */
function house(): string {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const stored = engine.save();

  if (stored instanceof Object) throw new TypeError(stored.refused.code);

  return stored;
}

beforeEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
});

afterEach(async () => {
  vi.useRealTimers();
  localStorage.clear();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

async function opened(document?: string): Promise<void> {
  await render(Editor, {
    wasm,
    store: keeping,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    ...(document !== undefined && { document }),
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

test("on a touch device Snap and Mehrfach stand at the foot of the mode bar and turn over", async () => {
  await opened(house());

  const names = page
    .getByRole("toolbar")
    .getByRole("button")
    .elements()
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the DOM, read in place.
    .map((button) => button.getAttribute("aria-label"));

  expect(names.slice(-2)).toEqual(["Snap", "Mehrfach"]);

  const snap = page.getByRole("button", { name: "Snap" });
  const multiple = page.getByRole("button", { name: "Mehrfach" });

  // Snapping is on until the toggle stands for Alt.
  await expect.element(snap).toHaveAttribute("aria-pressed", "true");
  await expect.element(multiple).toHaveAttribute("aria-pressed", "false");

  await tap(snap);
  await tap(multiple);

  await expect.element(snap).toHaveAttribute("aria-pressed", "false");
  await expect.element(multiple).toHaveAttribute("aria-pressed", "true");

  // A mode chosen turns Mehrfach off; Snap stays as it was left.
  await tap(page.getByRole("radio", { name: "Verschieben" }));

  await expect.element(multiple).toHaveAttribute("aria-pressed", "false");
  await expect.element(snap).toHaveAttribute("aria-pressed", "false");
});

test("a finger held on a house opens its menu once the long press is reached, and lifting leaves it", async () => {
  keepOpening();
  await opened(house());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onSouth = [1, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onSouth) ?? [0, 0];
  const finger = [{ x: canvas.left + x, y: canvas.top + y, id: 1 }];

  await cdp().send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: finger });

  // Not yet: a finger held a moment is no long press.
  vi.advanceTimersByTime(200);
  expect(page.getByRole("menu").query()).toBeNull();

  vi.advanceTimersByTime(600);
  await expect.element(page.getByRole("menu")).toBeVisible();

  await cdp().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  await expect.element(page.getByRole("menu")).toBeVisible();
});

test("a finger's tap on the peek's header pulls the sheet up, and its handle lets it down", async () => {
  await opened(house());

  const handle = page.getByRole("button", { name: "Inspektor aufziehen" });
  const title = page.getByRole("heading", { name: "Gebäude" }).element().parentElement;

  await expect.element(handle).toHaveAttribute("aria-expanded", "false");

  // The title is a handle for a pointer: a button laid over it.
  await tap(page.elementLocator(title!.querySelector("button")!));

  await expect.element(handle).toHaveAttribute("aria-expanded", "true");

  await tap(handle);

  await expect.element(handle).toHaveAttribute("aria-expanded", "false");
});
