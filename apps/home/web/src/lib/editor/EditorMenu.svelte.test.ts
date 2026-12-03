// The editor's context menu on the kit's component (ADR 31 *The menu*, #1016): its shape, and that
// it and what it opens stay inside the canvas. Which entries a selection gets is `menu.test.ts`'s.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { Action } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Item } from "../../../../../../packages/builder/src/editor/menu.ts";
import { onDesktop } from "./canvas.harness.ts";
import Harness from "./menu.harness.svelte";

onDesktop();

const PART: Item[] = [
  { action: "move" },
  { action: "rotate" },
  { action: "resize" },
  { action: "editShape" },
  { action: "duplicate" },
  { action: "delete" },
  { action: "add.window" },
];

const canvas = () => page.getByTestId("canvas").element();
const menu = () => page.getByRole("menu", { name: "Kontextmenü" });

/** A row by its word: its name also holds its key. */
const row = (word: string) => page.getByRole("menuitem", { name: new RegExp(`^${word}`, "u") });

/** A row's laid-out height: the spring-in's scale leaves it alone. */
function heightOf(word: string): number {
  const element = row(word).element();

  return element instanceof HTMLElement ? element.offsetHeight : Number.NaN;
}

const viewport = () => document.querySelector<HTMLElement>('[data-slot="context-menu-viewport"]');

/** The open menu's surface, once it has settled where the kit puts it. */
const surface = () => document.querySelector<HTMLElement>('[data-slot="context-menu-content"]');

test("a right click released on the editor's menu opens no browser menu", async () => {
  await render(Harness, { menu: { at: [20, 20], items: [{ action: "delete" }] } });
  await expect.element(menu()).toBeVisible();

  const released = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });

  expect(menu().element().dispatchEvent(released)).toBe(false);
});

test("a right click released on a submenu opens no browser menu", async () => {
  await render(Harness, {
    menu: {
      at: [20, 20],
      items: [
        { action: "add.window" },
        { action: "add.battery.7", name: "Deye SUN-10K · Batteriespeicher" },
      ],
    },
  });
  await page.getByRole("menuitem", { name: /^Gerät aufhängen/u }).click();

  const device = page.getByRole("menuitem", { name: "Deye SUN-10K · Batteriespeicher" });

  await expect.element(device).toBeVisible();

  const released = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });

  expect(device.element().dispatchEvent(released)).toBe(false);
});

test("an object's menu has its list name over one line of facts, and empty ground has neither", async () => {
  const screen = await render(Harness, {
    menu: { at: [20, 20], items: PART },
    title: { name: "Fenster 2", facts: "1,20 × 1,40 m" },
  });

  await expect.element(menu().getByText("Fenster 2")).toBeVisible();
  await expect.element(menu().getByText("1,20 × 1,40 m")).toBeVisible();

  await screen.rerender({ menu: { at: [20, 20], items: PART }, title: undefined });
  await expect.element(menu().getByText("Fenster 2")).not.toBeInTheDocument();
});

test("rows hold an icon, a word and its key, in groups divided by separators, Delete last and red", async () => {
  await render(Harness, { menu: { at: [20, 20], items: PART } });
  await expect.element(menu()).toBeVisible();

  const rows = [
    ...document.querySelectorAll<HTMLElement>(
      '[data-slot="context-menu-item"], [data-slot="context-menu-sub-trigger"]',
    ),
  ];

  const words: (string | null)[] = [];
  let icons = 0;

  for (const each of rows) {
    words.push(each.textContent);

    if (each.querySelector("svg") !== null) icons += 1;
  }

  expect(words).toEqual([
    expect.stringContaining("Verschieben"),
    expect.stringContaining("Drehen"),
    expect.stringContaining("Größe ändern"),
    expect.stringContaining("Form bearbeiten"),
    expect.stringContaining("An der Wand hinzufügen"),
    expect.stringContaining("Duplizieren"),
    expect.stringContaining("Löschen"),
  ]);
  expect(icons).toBe(rows.length);
  expect(rows[0]?.textContent).toContain("M");
  expect(rows[5]?.textContent).toContain("Strg D");
  expect(rows[6]?.dataset.variant).toBe("destructive");
  expect(rows[0]?.dataset.variant).toBe("default");

  // Transforms, adds, then Duplicate and Delete: two dividers.
  expect(document.querySelectorAll('[data-slot="context-menu-separator"]')).toHaveLength(2);
});

test("the mode in force is ticked in place of its key", async () => {
  await render(Harness, { menu: { at: [20, 20], items: PART }, mode: "move" });
  await expect.element(menu()).toBeVisible();

  const moving = row("Verschieben");

  await expect.element(moving).toHaveAttribute("aria-current", "true");
  expect(moving.element().textContent).not.toContain("M");
  expect(moving.element().querySelector('[data-slot="tick"]')).not.toBeNull();
  await expect.element(row("Drehen")).not.toHaveAttribute("aria-current");
});

test("a row is 28 px high for a mouse", async () => {
  await render(Harness, { menu: { at: [20, 20], items: PART } });
  await expect.element(menu()).toBeVisible();

  expect(heightOf("Drehen")).toBe(28);
});

const [W, H] = [640, 480];

for (const [name, at] of [
  ["top left", [2, 2]],
  ["top right", [W - 2, 2]],
  ["bottom left", [2, H - 2]],
  ["bottom right", [W - 2, H - 2]],
] as const) {
  test(`a menu opened at the canvas's ${name} corner lies wholly inside it`, async () => {
    await render(Harness, { menu: { at, items: PART }, width: W, height: H });
    await expect.element(menu()).toBeVisible();

    // The spring-in settles: the rect is read as the kit left it.
    await expect
      .poll(() => {
        const [box, inside] = [
          surface()?.getBoundingClientRect(),
          canvas().getBoundingClientRect(),
        ];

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

test("a second right click moves the open menu to its new point", async () => {
  const screen = await render(Harness, { menu: { at: [20, 20], items: PART } });

  await expect.element(menu()).toBeVisible();
  await screen.rerender({ menu: { at: [300, 200], items: PART } });

  await expect
    .poll(
      () => (surface()?.getBoundingClientRect().left ?? 0) - canvas().getBoundingClientRect().left,
    )
    .toBeCloseTo(300, 0);
});

test("a menu taller than the canvas scrolls inside itself", async () => {
  const items: Item[] = [
    ...PART,
    { action: "add.balcony" },
    { action: "add.frontDoor" },
    { action: "add.garageDoor" },
    { action: "add.frenchWindow" },
  ];

  await render(Harness, { menu: { at: [20, 20], items }, height: 160 });
  await expect.element(menu()).toBeVisible();

  await expect
    .poll(() => (viewport()?.scrollHeight ?? 0) > (viewport()?.clientHeight ?? 0))
    .toBe(true);
  expect(surface()?.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    canvas().getBoundingClientRect().bottom,
  );
});

test("the menu is a canvas chip: it does not blur the canvas", async () => {
  await render(Harness, { menu: { at: [20, 20], items: PART } });
  await expect.element(menu()).toBeVisible();

  const chip = surface();

  if (chip === null) throw new Error("the menu is not open");

  expect(getComputedStyle(chip).backdropFilter).toBe("none");
});

test("a menu item asks its action of the editor, as chosen from the menu", async () => {
  const asked: [Action, "menu"][] = [];

  await render(Harness, {
    menu: { at: [20, 20], items: PART },
    onact: (action: Action, chosen: "menu") => asked.push([action, chosen]),
  });
  await row("Drehen").click();

  expect(asked).toEqual([["rotate", "menu"]]);
});

test("a device with none left to place is one greyed row that says why", async () => {
  await render(Harness, {
    menu: { at: [20, 20], items: [{ action: "add.equipment", why: "no_device" }] },
  });

  await expect.element(menu().getByText("Gerät aufstellen")).toBeVisible();
  await expect.element(menu().getByText("Kein Gerät ohne Platz.")).toBeVisible();
});

test("each device of a wall's menu hangs from one submenu, by its name", async () => {
  await render(Harness, {
    menu: {
      at: [20, 20],
      items: [
        { action: "add.window" },
        { action: "add.battery.7", name: "Deye SUN-10K · Batteriespeicher" },
      ],
    },
  });
  await page.getByRole("menuitem", { name: /^Gerät aufhängen/u }).click();

  await expect
    .element(page.getByRole("menuitem", { name: "Deye SUN-10K · Batteriespeicher" }))
    .toBeVisible();
});
