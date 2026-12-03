// The editor's context menu opened over the canvas by a right click (ADR 31 *The menu*, #1016): it
// opens beside the pointer, Esc and a click on the canvas take it back, and a choice there is taken.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, type Store } from "@sunreye/builder/editor";
import { settle } from "../motion/clock.harness.ts";
import { keeping, onCanvas, onDesktop, played, stored, wasm, watched } from "./canvas.harness.ts";

onDesktop();

const refusal = (code: string): string => code;

const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;

afterEach(() => {
  vi.restoreAllMocks();
  // The views are kept per browser (#927): each test opens on the opening camera.
  localStorage.clear();
});

/** A right click on the house, in the middle of the opening view: its menu opens beside it. */
async function opened(store: Store, at: readonly [number, number] = [0.5, 0.5]) {
  await render(Editor, { wasm, store, filters: FILTERS, document: stored(), refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  const [x, y] = onCanvas(at[0], at[1]);
  const right = { button: "right", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...right, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...right, type: "mouseReleased" });

  const menu = page.getByRole("menu", { name: "Kontextmenü" });

  await expect.element(menu).toBeVisible();

  return { menu, x };
}

test("Esc takes back the open menu", async () => {
  const { menu } = await opened(keeping());

  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
});

test("Esc takes back the menu with a submenu open", async () => {
  // Empty ground: the drawing tools are a submenu.
  const { menu } = await opened(keeping(), [0.15, 0.15]);

  await page.getByRole("menuitem", { name: /^Zeichnen/u }).click();
  await expect.element(page.getByRole("menuitem", { name: /^Gebäude zeichnen/u })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
});

test("a click on the canvas closes the menu with a submenu open", async () => {
  const { menu } = await opened(keeping(), [0.15, 0.15]);

  await page.getByRole("menuitem", { name: /^Zeichnen/u }).click();
  await expect.element(page.getByRole("menuitem", { name: /^Gebäude zeichnen/u })).toBeVisible();

  const [x, y] = onCanvas(0.9, 0.9);
  const left = { button: "left", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mouseReleased" });
  await expect.element(menu).not.toBeInTheDocument();
});

test("a click on the canvas away from the menu closes it", async () => {
  const { menu } = await opened(keeping());
  const [x, y] = onCanvas(0.9, 0.9);
  const left = { button: "left", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mouseReleased" });
  await expect.element(menu).not.toBeInTheDocument();
});

test("a right click on the house opens the menu beside it, and Delete there removes it", async () => {
  const drawn = watched();
  const store = keeping();
  const { menu, x } = await opened(store);

  // The kit's spring-in settles first.
  await expect.poll(() => menu.element().getBoundingClientRect().left).toBeCloseTo(x, 0);

  await userEvent.click(menu.getByRole("menuitem", { name: /^Löschen/u }));
  played();

  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(page.getByRole("status")).toBeVisible();
  drawn();

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  expect(store.kept).toEqual(['{"version":1,"nextId":12,"scene":{"buildings":[]}}']);
});
