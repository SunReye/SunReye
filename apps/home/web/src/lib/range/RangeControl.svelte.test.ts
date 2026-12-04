import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { applyChoice } from "../components/choice-picker.harness.ts";
import "../../app.css";
import type { Bounds, Kind, Ranged } from "./range.ts";
import { haptics } from "@sunreye/ui/haptics";
import { dragBy } from "./drag.harness.ts";
import RangeControl from "./RangeControl.svelte";
import { realTimers } from "../motion/clock.harness.ts";

beforeEach(() => {
  // The finger's speed and the pane's spring on the test's clock.
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
    ],
  });
});

afterEach(() => {
  realTimers();
  vi.restoreAllMocks();
});

const BOUNDS: Bounds = {
  from: "2026-11-03",
  to: "2026-11-05",
  fromHour: 0,
  toHour: 24,
  min: "2000-01-01",
  max: "2026-11-12",
  onchange: () => {},
};

/** A model at November 2026, and every kind and step the control asks of it. */
function control(kind: Kind = "month", custom: Bounds = BOUNDS) {
  const kinds: string[] = [];
  const steps: number[] = [];

  const model: Ranged = {
    range: { kind, from: 20_758, to: 20_788 },
    label: "November 2026",
    via: { id: 1, kind: "none", a: 0, b: 1, inward: true, dir: 0 },
    canPrev: true,
    canNext: false,
    custom,
    setKind: (k) => {
      kinds.push(k);
    },
    step: (d) => {
      steps.push(d);
    },
  };

  return { kinds, steps, model };
}

test("a kind is chosen from day to custom, and the arrows step", async () => {
  const c = control();
  const screen = await render(RangeControl, { model: c.model });

  await screen.getByRole("radio", { name: "Woche" }).click();
  await screen.getByRole("button", { name: "Früher" }).click();

  expect(c.kinds).toEqual(["week"]);
  expect(c.steps).toEqual([-1]);
  await expect.element(screen.getByRole("button", { name: "Später" })).toBeDisabled();
  await expect.element(screen.getByText("November 2026")).toBeVisible();
});

test("a custom range shows its bounds by date and hour", async () => {
  const changes: (string | number)[][] = [];

  const c = control("custom", {
    ...BOUNDS,
    onchange: (from, to, fromHour, toHour) => {
      changes.push([from, to, fromHour, toHour]);
    },
  });

  const screen = await render(RangeControl, { model: c.model });

  await screen.getByRole("combobox", { name: "Von Uhrzeit" }).click();
  await applyChoice("Von Uhrzeit", "8 Uhr");

  expect(changes).toEqual([["2026-11-03", "2026-11-05", 8, 24]]);
});

test("a custom bound's date is picked from a calendar, between its limits", async () => {
  const changes: [string, string, number, number][] = [];

  const c = control("custom", {
    ...BOUNDS,
    onchange: (from, to, fromHour, toHour) => {
      changes.push([from, to, fromHour, toHour]);
    },
  });

  const screen = await render(RangeControl, { model: c.model });

  await screen.getByRole("button", { name: "Bis Datum" }).click();

  // The end may not come before the start.
  await expect.element(page.getByRole("button", { name: /, 2\. November 2026/u })).toBeDisabled();

  await page.getByRole("button", { name: /, 10\. November 2026/u }).click();

  expect(changes).toEqual([["2026-11-03", "2026-11-10", 0, 24]]);
  await expect.element(page.getByRole("grid")).not.toBeInTheDocument();
});

test("a flick on the range's label steps it once, with one tick", async () => {
  const selection = vi.spyOn(haptics, "selection");
  const { steps, model } = control();

  await render(RangeControl, { model });
  await dragBy(page.getByText("November 2026").element(), 120);

  expect(steps).toEqual([-1]);
  expect(selection).toHaveBeenCalledOnce();
});

test.each([400, 470, 520])(
  "in a %i px column, the kinds and the stepper never run past it",
  async (width) => {
    const column = document.createElement("div");

    column.style.width = `${width}px`;
    document.body.append(column);

    try {
      const { model } = control();

      const screen = await render(RangeControl, {
        target: column,
        props: { model: { ...model, label: "KW 45 · 3. Nov.–9. Nov. 2025" } },
      });

      await expect.element(screen.getByRole("radio", { name: "Woche" })).toBeVisible();

      // Boxes, not scrollWidth: on touch a 44 px hit area reaches past a control unseen.
      const right = Math.max(
        // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element is mutable.
        ...[...column.querySelectorAll("button")].map((each) => each.getBoundingClientRect().right),
      );

      expect(right).toBeLessThanOrEqual(column.getBoundingClientRect().right);
    } finally {
      column.remove();
    }
  },
);

test("the forecast's start hour uses the shared wheel drawer on touch", async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await page.viewport(390, 844);

  try {
    const changed = vi.fn();

    const c = control("custom", {
      ...BOUNDS,
      onchange: (from, to, start, end) => {
        changed(from, to, start, end);
      },
    });

    const screen = await render(RangeControl, { model: c.model });

    await screen.getByRole("combobox", { name: "Von Uhrzeit" }).click();

    const picker = page.getByRole("dialog", { name: "Von Uhrzeit" });

    await expect.element(picker).toHaveAttribute("data-slot", "drawer-content");
    await expect.element(picker.getByRole("spinbutton")).toHaveAttribute("aria-valuetext", "0 Uhr");
    await applyChoice("Von Uhrzeit", "8 Uhr");

    expect(changed).toHaveBeenCalledExactlyOnceWith("2026-11-03", "2026-11-05", 8, 24);
  } finally {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await page.viewport(414, 896);
  }
});
