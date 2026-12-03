// The view bar as one canvas chip (ADR 35 *The view bar*, ADR 21 *Canvas chips*, #1040): every
// control 36 px high with the same corners on one surface, the groups divided by rules: compass ·
// 3D/2D and views · aerial image · sun and weather; in the roof view the compass shows north but
// cannot turn it, and its tooltip says why. What is read is each box and computed style as laid.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { AERIAL } from "./aerial.harness.ts";
import { keepOpening, onDesktop, onPage, played } from "./canvas.harness.ts";
import { press } from "./pointer.harness.ts";

const wasm = await fetchWasm();

onDesktop();

afterEach(() => {
  localStorage.clear();
});

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-03T00:00:00Z", warnings: [] }),
};

const FILTERS = [{ name: "dach", pickable: ["face"], modes: ["select"] }] as const;

const timed = { place: { latitude: 52.52, longitude: 13.38 }, zone: "Europe/Berlin" };

/** A gabled house round the origin. */
function gabled(): string {
  const engine = openEngine(wasm);

  engine.apply({
    op: "placeRoof",
    roof: "satteldach",
    corner: [-5, -4],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 6,
  });

  const document = engine.save();

  if (document instanceof Object) throw new TypeError("no house");

  return document;
}

async function opened(): Promise<Element> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: FILTERS,
    refusal: (code: string) => code,
    document: gabled(),
    aerial: AERIAL,
    timed,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  return page.getByRole("group", { name: "Ansicht" }).element();
}

/** What a person presses in `bar`: its buttons and its switch's options. */
const controlsOf = (bar: Element): HTMLElement[] => [
  ...bar.querySelectorAll<HTMLElement>("button, [role=radio]"),
];

/** Whether `element` casts a shadow one can see: any of its shadows' colours not transparent. */
const shadowed = (element: Element): boolean =>
  (getComputedStyle(element).boxShadow.match(/rgba?\([^)]*\)/gu) ?? []).some(
    (colour) => !/,\s*0\)$/u.test(colour),
  );

/** What the open tooltip says. */
const tipped = (): string =>
  document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? "";

const rulesOf = (bar: Element): number => bar.querySelectorAll("[data-slot=separator]").length;

test("the view bar is one 44 px chip: every control 36 px high with the same corners, no shadow but the bar's, the groups divided by rules", async () => {
  const bar = await opened();

  expect(bar.getBoundingClientRect().height).toBe(44);
  expect(shadowed(bar)).toBe(true);

  const controls = controlsOf(bar);
  // Compass, 3D, 2D, views, aerial image, sun, weather.
  expect(controls.length).toBeGreaterThanOrEqual(7);

  const radius = getComputedStyle(controls[0] ?? bar).borderRadius;

  for (const control of controls) {
    expect(
      control.getBoundingClientRect().height,
      control.ariaLabel ?? control.textContent ?? "",
    ).toBe(36);
    expect(getComputedStyle(control).borderRadius).toBe(radius);
    expect(shadowed(control)).toBe(false);
  }

  // Compass · 3D/2D and views · aerial image · sun and weather.
  expect(rulesOf(bar)).toBe(3);
});

test("in the roof view the compass shows north but is disabled, and its tooltip says the roof view does not turn", async () => {
  await opened();

  await press("mouse", [onPage([2, 3 + 1.5 * 0.75, 2.5])]);
  await userEvent.click(page.getByRole("button", { name: "Mehr" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Dachansicht" }));

  const bar = page.getByRole("group", { name: "Ansicht" });
  const compass = bar.getByRole("button", { name: "Kompass: Norden oben" });

  await expect.element(bar.getByRole("button", { name: "Zurück" })).toBeVisible();
  await expect.element(compass).toHaveAttribute("aria-disabled", "true");

  compass.element().focus();

  await expect
    .poll(tipped)
    .toContain("Die Dachansicht blickt senkrecht auf ihre Fläche und dreht sich nicht.");
  // Compass · Back · sun and weather.
  expect(rulesOf(bar.element())).toBe(2);
});
