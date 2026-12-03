// The editor on a phone and a portrait tablet (#908, #929): the canvas fills the screen, the
// inspector is a sheet over its lower edge that peeks at its header and is pulled up, undo lies on
// the canvas (there is no "+": the lists' ＋ add), the status line is one row, and the mode rail runs down the canvas's left edge. The page is a phone's: 414 px wide.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type PlantDevice, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { chooseLevel, keepOpening, plusAdd } from "./canvas.harness.ts";
import { press } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

const refusal = (code: string): string => code;

/** A store that keeps every Save at once. */
const keeping: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] }),
};

/** The editor as Home opens it, on `document` where one is stored. */
async function mount(document?: string, plant?: readonly PlantDevice[]): Promise<void> {
  await render(Editor, {
    wasm,
    store: keeping,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal,
    ...(document !== undefined && { document }),
    ...(plant !== undefined && { plant }),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
}

/** The editor on a house standing, unless `document` is another. */
const opened = (document = house()) => mount(document);

afterEach(async () => {
  document.documentElement.style.removeProperty("--bar-clear");
  localStorage.clear();
  await page.viewport(414, 896);
});

/** A row of the level's list: the sheet's body, which a peeking sheet holds inert. */
const row = () => page.getByRole("button", { name: /^Haus\b/u });

const grip = () => page.getByRole("button", { name: "Inspektor aufziehen" });

/** A house standing, as the core stores it. */
function house(): string {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const stored = engine.save();

  if (stored instanceof Object) throw new TypeError(stored.refused.code);

  return stored;
}

test("on a phone an empty scene's templates are in reach at once: the sheet starts pulled up", async () => {
  await mount();

  await expect.element(grip()).toHaveAttribute("aria-expanded", "true");
  await expect
    .element(page.getByRole("button", { name: "Einfamilienhaus mit Satteldach" }))
    .toBeVisible();

  await userEvent.click(page.getByRole("button", { name: "Leer beginnen" }));

  await expect.element(grip()).toHaveAttribute("aria-expanded", "false");
});

test("on a phone a template chosen sends the sheet back to its peek: the house shows", async () => {
  await mount();

  await expect.element(grip()).toHaveAttribute("aria-expanded", "true");

  await userEvent.click(page.getByRole("button", { name: "Einfamilienhaus mit Satteldach" }));

  await expect.element(grip()).toHaveAttribute("aria-expanded", "false");
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).toBeVisible();
});

test("on a phone the inspector peeks at its header; pulled up it opens and hides the lower zones", async () => {
  await opened();

  await expect.element(page.getByRole("heading", { name: "Gebäude" })).toBeVisible();
  // Peeking, its body cannot be reached; undo lies on the canvas above it.
  expect(row().element().closest("[inert]")).not.toBeNull();
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).toBeVisible();

  await userEvent.click(grip());

  await expect.element(grip()).toHaveAttribute("aria-expanded", "true");
  expect(row().element().closest("[inert]")).toBeNull();
  // The lower zones give way instead of being covered.
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).not.toBeInTheDocument();

  await userEvent.click(grip());

  await expect.element(page.getByRole("button", { name: "Rückgängig" })).toBeVisible();
});

test("the sheet is pulled up by dragging its handle up and down by dragging it down", async () => {
  await opened();

  const handle = grip().element();

  const drag = (from: number, to: number) => {
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { pointerId: 7, clientY: from, bubbles: true }),
    );
    handle.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 7, clientY: to, bubbles: true }),
    );
  };

  drag(800, 700);

  await expect.element(grip()).toHaveAttribute("aria-expanded", "true");

  drag(500, 640);

  await expect.element(grip()).toHaveAttribute("aria-expanded", "false");
});

test("the peeking sheet rests above the shell's bottom bar, nothing of its header behind it", async () => {
  document.documentElement.style.setProperty("--bar-clear", "64px");
  await opened();

  const { bottom } = page
    .getByRole("heading", { name: "Gebäude" })
    .element()
    .getBoundingClientRect();

  expect(bottom).toBeLessThanOrEqual(window.innerHeight - 64);
  expect(bottom).toBeGreaterThan(window.innerHeight - 64 - 80);
});

test('on a portrait tablet the inspector is a sheet too, with undo in the Save cluster and no "+" on the canvas', async () => {
  await page.viewport(768, 1024);
  await opened();

  await expect.element(grip()).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Hinzufügen", exact: true }))
    .not.toBeInTheDocument();
});

test("a selected roof face's page adds the ready dormers from its ＋ on a pulled-up sheet", async () => {
  keepOpening();
  await opened(house());
  await userEvent.click(grip());
  await chooseLevel("Module");
  await userEvent.click(grip());
  // The sheet has gone down: it no longer lies over the roof.
  await expect
    .poll(() => page.getByRole("complementary").element().getBoundingClientRect().top)
    .toBeGreaterThan(700);

  // On the south roof face, 1 m in from its eave at x = 1, seen from the opening camera.
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onSouth = [1, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onSouth) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);
  await userEvent.click(grip());
  await plusAdd("Satteldachgaube");

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test("the status line is one row that never wraps; what does not fit scrolls", async () => {
  await opened();
  await userEvent.click(page.getByRole("radio", { name: "Verschieben" }));
  await expect.element(page.getByText("Wähle ein Objekt aus.")).toBeVisible();

  const line = page.getByRole("group", { name: "Status" }).element();
  const style = getComputedStyle(line);

  expect(style.whiteSpace).toBe("nowrap");
  expect(style.overflowX).toBe("auto");
  expect(line.getBoundingClientRect().height).toBeLessThanOrEqual(40);
});

test("the modes are a vertical rail along the canvas's left edge, centred", async () => {
  await opened();

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const rail = page.getByRole("toolbar").element().getBoundingClientRect();

  expect(rail.left - canvas.left).toBeLessThanOrEqual(16);
  expect(rail.height).toBeGreaterThan(rail.width);
  expect(rail.top + rail.height / 2).toBeCloseTo(canvas.top + canvas.height / 2, -1);
  // No touch device: Snap and Mehrfach stay out of it.
  await expect.element(page.getByRole("button", { name: "Mehrfach" })).not.toBeInTheDocument();
});

test("the Equipment level offers the plant's inverters in the pulled-up sheet; one chosen hangs and is picked", async () => {
  await mount(house(), [{ id: 7, name: "Deye SUN-10K", kinds: ["inverter"] }]);
  await userEvent.click(grip());
  await chooseLevel("Geräte");

  const devices = page.getByRole("region", { name: "Gerät hinzufügen" });

  await userEvent.click(devices.getByRole("button", { name: "Deye SUN-10K Wechselrichter" }));

  // It hangs and is picked: its page shows its device.
  await expect.element(page.getByRole("region", { name: "Gerät", exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});
