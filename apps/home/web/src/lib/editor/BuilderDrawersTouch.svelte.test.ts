import "../../app.css";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor } from "@sunreye/builder/editor";
import { finish } from "../motion/animations.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { keeping, middleOf, stored, wasm } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { press, tap } from "./pointer.harness.ts";

beforeEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await page.viewport(360, 580);
});

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.viewport(414, 896);
  localStorage.clear();
});

async function openedBuilder(): Promise<void> {
  await render(Editor, {
    wasm,
    document: stored(),
    store: keeping(),
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
  });
  await settle(() => page.getByRole("complementary").query() !== null);
}

test("the mobile inspector has a centered shared Drawer handle after resizing", async () => {
  await openedBuilder();

  const grip = page.getByRole("button", { name: "Inspektor aufziehen" });
  const handle = grip.element();
  const drawer = handle.closest('[data-slot="drawer-content"]');

  expect(drawer).not.toBeNull();
  expect(drawer?.getAttribute("aria-modal")).toBe("false");

  await finish(() => handle.contains(document.elementFromPoint(...middleOf(handle))));

  const [x, y] = middleOf(handle);
  const [middle] = middleOf(page.getByRole("complementary").element());

  expect(x).toBeCloseTo(middle, 0);
  expect(handle.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

  await page.viewport(360, 700);
  await finish(() => Math.abs(middleOf(grip.element())[1] - (y + 120)) < 0.5);
});

test("the mobile inspector can reopen with a tap after swiping it closed", async () => {
  await openedBuilder();

  const grip = page.getByRole("button", { name: "Inspektor aufziehen" });
  const handle = grip.element();

  await finish(() => handle.contains(document.elementFromPoint(...middleOf(handle))));

  const [x, y] = middleOf(handle);
  const started = Date.now();

  await swipe(x, y, -1, started + 600);
  await expect.element(grip).toHaveAttribute("aria-expanded", "true");

  await finish();
  const [, top] = middleOf(grip.element());

  expect(top).toBeLessThan(y - 100);

  await swipe(x, top, 1, started + 1200);
  await expect.element(grip).toHaveAttribute("aria-expanded", "false");
  await finish();

  const point = middleOf(grip.element());

  expect(grip.element().contains(document.elementFromPoint(...point))).toBe(true);
  await press("touch", [point]);
  await expect.element(grip).toHaveAttribute("aria-expanded", "true");
});

async function swipe(x: number, y: number, direction: -1 | 1, now: number): Promise<void> {
  // Vaul lets a snap settle before accepting another drag.
  vi.useFakeTimers({ toFake: ["Date"], now });

  try {
    await press("touch", [
      [x, y],
      [x, y + direction * 100],
      [x, y + direction * 240],
    ]);
  } finally {
    vi.useRealTimers();
  }
}

test("Save options open above the mobile inspector and leave the list clear", async () => {
  await openedBuilder();

  const grip = page.getByRole("button", { name: "Inspektor aufziehen" });

  await press("touch", [middleOf(grip.element())]);
  await finish();
  await tap(page.getByRole("button", { name: "Speichern: Optionen" }));

  const redo = page.getByRole("button", { name: "Wiederholen" });

  await expect.element(redo).toBeVisible();
  await expect.element(page.getByRole("button", { name: /^Gilt ab/u })).toBeVisible();
  await finish();

  const popover = redo.element().closest('[data-slot="popover-content"]')!.getBoundingClientRect();
  const sheet = page.getByRole("complementary").element().getBoundingClientRect();

  expect(popover.top).toBeGreaterThanOrEqual(0);
  expect(popover.bottom).toBeLessThanOrEqual(sheet.top);
});

test("dismissing a stacked date picker restores the inspector's peek", async () => {
  await openedBuilder();

  const grip = page.getByRole("button", { name: "Inspektor aufziehen" });
  const handle = grip.element();

  await finish(() => handle.contains(document.elementFromPoint(...middleOf(handle))));

  const before = middleOf(handle);
  const date = page.getByRole("dialog", { name: "Gilt ab" });

  await tap(page.getByRole("button", { name: "Speichern: Optionen" }));
  await tap(page.getByRole("button", { name: /^Gilt ab/u }));
  await expect.element(date).toBeVisible();
  expect(middleOf(handle)[1]).toBeCloseTo(before[1], 0);
  await userEvent.keyboard("{Escape}");
  await expect.element(date).not.toBeInTheDocument();
  await finish();

  await expect.element(grip).toHaveAttribute("aria-expanded", "false");
  expect(middleOf(handle)[1]).toBeCloseTo(before[1], 0);
});
