// The context menu's submenus (ADR 31 *The menu*, #1017): what is added stands in one beside its
// row, one level deep, named alone, inside the canvas at each corner and scrolling in itself.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { Item } from "../../../../../../packages/builder/src/editor/menu.ts";
import { DORMER_ACTIONS } from "../../../../../../packages/builder/src/editor/ready.ts";
import { onDesktop } from "./canvas.harness.ts";
import Harness from "./menu.harness.svelte";

onDesktop();

const [W, H] = [640, 480];

const canvas = () => page.getByTestId("canvas").element();
const menu = () => page.getByRole("menu", { name: "Kontextmenü" });

const scroller = () =>
  document.querySelector<HTMLElement>('[data-slot="context-menu-sub-viewport"]');

const DORMERS: Item[] = DORMER_ACTIONS.map((action) => ({ action }));

/** The open submenu's surface. */
const flyout = () => document.querySelector<HTMLElement>('[data-slot="context-menu-sub-content"]');

test("what is added stands in a submenu beside its row, its rows named alone", async () => {
  await render(Harness, {
    menu: {
      at: [20, 20],
      items: [
        { action: "move" },
        { action: "add.window" },
        { action: "add.balcony" },
        { action: "delete" },
      ],
    },
  });
  await expect.element(menu()).toBeVisible();

  // The adds are one row until it is asked for.
  await expect.element(page.getByRole("menuitem", { name: "Fenster" })).not.toBeInTheDocument();
  await page.getByRole("menuitem", { name: /^An der Wand hinzufügen/u }).click();
  await expect.element(page.getByRole("menuitem", { name: "Fenster" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Balkon" })).toBeVisible();
});

test("an add that cannot be done in a submenu is greyed with its reason", async () => {
  await render(Harness, {
    menu: {
      at: [20, 20],
      items: [{ action: "add.roofChimney" }, { action: "add.rackField", why: "roof_not_here" }],
    },
  });
  await page.getByRole("menuitem", { name: /^Auf dem Dach hinzufügen/u }).click();

  await expect
    .element(page.getByRole("menuitem", { name: /^Aufständerung/u }))
    .toHaveAttribute("aria-disabled", "true");
});

for (const [name, at] of [
  ["top left", [2, 2]],
  ["top right", [W - 2, 2]],
  ["bottom left", [2, H - 2]],
  ["bottom right", [W - 2, H - 2]],
] as const) {
  test(`the ready dormers' submenu stays inside the canvas, from a menu at its ${name} corner`, async () => {
    await render(Harness, {
      menu: { at, items: [...DORMERS, { action: "delete" }] },
      width: W,
      height: H,
    });
    await page.getByRole("menuitem", { name: /^Gaube setzen/u }).click();
    await expect.element(page.getByRole("menuitem", { name: "Satteldachgaube" })).toBeVisible();

    await expect
      .poll(() => {
        const [box, inside] = [flyout()?.getBoundingClientRect(), canvas().getBoundingClientRect()];

        return (
          box !== undefined &&
          box.left >= inside.left &&
          box.right <= inside.right &&
          box.top >= inside.top &&
          box.bottom <= inside.bottom
        );
      })
      .toBe(true);
  });
}

test("a submenu taller than the canvas scrolls inside itself", async () => {
  await render(Harness, { menu: { at: [20, 20], items: DORMERS }, height: 160 });
  await page.getByRole("menuitem", { name: /^Gaube setzen/u }).click();
  await expect.element(page.getByRole("menuitem", { name: "Satteldachgaube" })).toBeVisible();

  await expect
    .poll(() => (scroller()?.scrollHeight ?? 0) > (scroller()?.clientHeight ?? 0))
    .toBe(true);
  expect(flyout()?.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    canvas().getBoundingClientRect().bottom,
  );
});

test("a submenu is a canvas chip: it does not blur the canvas", async () => {
  await render(Harness, { menu: { at: [20, 20], items: DORMERS } });
  await page.getByRole("menuitem", { name: /^Gaube setzen/u }).click();
  await expect.element(page.getByRole("menuitem", { name: "Satteldachgaube" })).toBeVisible();

  const chip = flyout();

  if (chip === null) throw new Error("the submenu is not open");

  expect(getComputedStyle(chip).backdropFilter).toBe("none");
});

test("a ticked choice is marked current, and the action Enter takes is lit", async () => {
  await render(Harness, {
    menu: {
      at: [20, 20],
      items: [
        { action: "eave", ticked: true },
        { action: "gable" },
        { action: "makeRoof", enter: true },
      ],
    },
  });

  await expect
    .element(page.getByRole("menuitem", { name: /^Traufe/u }))
    .toHaveAttribute("aria-current", "true");
  await expect
    .element(page.getByRole("menuitem", { name: /^Giebel/u }))
    .not.toHaveAttribute("aria-current");
  await expect
    .element(page.getByRole("menuitem", { name: /^Dach erzeugen/u }))
    .toHaveAttribute("data-enter");
});
