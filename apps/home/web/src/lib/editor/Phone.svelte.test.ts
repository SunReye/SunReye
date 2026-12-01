// The editor on a phone and a portrait tablet (#908, #929): the canvas fills the screen, the
// inspector is a sheet over its lower edge that peeks at its header and is pulled up, undo and "+"
// lie on the canvas, "+" opens a sheet of everything that can be added, the status line is one
// row, and the mode rail runs down the canvas's left edge. The page is a phone's: 414 px wide.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type PlantDevice, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { keepOpening } from "./canvas.harness.ts";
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

const save = () => page.getByRole("button", { name: "Speichern" });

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

  await expect.element(page.getByRole("heading", { name: "Inspektor" })).toBeVisible();
  // Peeking, its body cannot be reached; undo and "+" lie on the canvas above it.
  expect(save().element().closest("[inert]")).not.toBeNull();
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Hinzufügen", exact: true })).toBeVisible();

  await userEvent.click(grip());

  await expect.element(grip()).toHaveAttribute("aria-expanded", "true");
  expect(save().element().closest("[inert]")).toBeNull();
  // The lower zones give way instead of being covered.
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Hinzufügen", exact: true }))
    .not.toBeInTheDocument();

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
    .getByRole("heading", { name: "Inspektor" })
    .element()
    .getBoundingClientRect();

  expect(bottom).toBeLessThanOrEqual(window.innerHeight - 64);
  expect(bottom).toBeGreaterThan(window.innerHeight - 64 - 80);
});

test('on a portrait tablet the inspector is a sheet too, with no undo or "+" on the canvas', async () => {
  await page.viewport(768, 1024);
  await opened();

  await expect.element(grip()).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Hinzufügen", exact: true }))
    .not.toBeInTheDocument();
});

test('"+" opens a sheet of the ready roofs; one chosen is added and the sheet closes', async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));
  await expect
    .element(page.getByRole("region", { name: "Fertiges Dach hinzufügen" }))
    .toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Walmdach", exact: true }));
  await expect
    .element(page.getByRole("region", { name: "Fertiges Dach hinzufügen" }))
    .not.toBeInTheDocument();

  await userEvent.click(grip());
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test('"+" offers what lies on the ground; a car place chosen is added and the sheet closes', async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));

  const surroundings = page.getByRole("region", { name: "Zur Umgebung hinzufügen" });

  await expect.element(surroundings.getByRole("button", { name: "Bodenfläche" })).toBeVisible();
  await expect.element(surroundings.getByRole("button", { name: "Zaun" })).toBeVisible();
  await userEvent.click(surroundings.getByRole("button", { name: "Stellplatz" }));
  await expect.element(surroundings).not.toBeInTheDocument();

  await userEvent.click(grip());
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test('"+" offers the obstacles; a hedge chosen is added and the sheet closes', async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));

  const obstacles = page.getByRole("region", { name: "Hindernis hinzufügen" });

  await expect.element(obstacles.getByRole("button", { name: "Laubbaum" })).toBeVisible();
  await userEvent.click(obstacles.getByRole("button", { name: "Hecke" }));
  await expect.element(obstacles).not.toBeInTheDocument();

  await userEvent.click(grip());
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test('"+" offers the ready dormers while one sloped roof face is selected', async () => {
  keepOpening();
  await opened(house());
  await userEvent.click(grip());
  await userEvent.click(page.getByRole("button", { name: "Module" }));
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
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));
  await expect
    .element(page.getByRole("dialog").getByRole("region", { name: "Gaube hinzufügen" }))
    .toBeVisible();
  await userEvent.click(
    page.getByRole("dialog").getByRole("button", { name: "Satteldachgaube setzen" }),
  );
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

test("the status line is one row that never wraps; what does not fit scrolls", async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Verschieben" }));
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

test('"+" on the Equipment level offers the plant\'s inverters; one chosen hangs, and then none is left', async () => {
  await mount(house(), [{ id: 7, name: "Deye SUN-10K", kinds: ["inverter"] }]);
  await userEvent.click(grip());
  await userEvent.click(page.getByRole("button", { name: "Geräte", exact: true }));
  await userEvent.click(grip());
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));

  const devices = page.getByRole("dialog").getByRole("region", { name: "Gerät hinzufügen" });

  await userEvent.click(devices.getByRole("button", { name: "Deye SUN-10K Wechselrichter" }));
  await expect.element(devices).not.toBeInTheDocument();

  // As the level's own list says, not that the level holds nothing.
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));
  await expect.element(devices.getByText("Kein Gerät ohne Platz.")).toBeVisible();
  await expect.element(page.getByText("Hier ist noch nichts.")).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");

  await userEvent.click(grip());
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});
