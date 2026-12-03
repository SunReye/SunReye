// The roof chooser on a building's page (ADR 35 *The roof chooser*, #1035): the five main roofs
// pictured, the others behind "Weitere Dachformen", a roof pressed reshapes at once, "First drehen"
// turns the ridge, and a change that would remove modules says how many and waits for a yes. A
// building no ready roof made says "Frei" and offers none. The controller's own cases are
// `roof-chooser.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { chooseLevel, keepOpening } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const wasm = await fetchWasm();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-03T00:00:00Z", warnings: [] }),
};

function documentOf(...operations: readonly Operation[]): string {
  const engine = openEngine(wasm);

  for (const operation of operations) engine.apply(operation);

  const saved = engine.save();

  if (saved instanceof Object) throw new TypeError(saved.refused.code);

  return saved;
}

/** The editor open on `document`, its Haus picked from the Gebäude list. */
async function opened(document: string): Promise<void> {
  keepOpening();
  await page.viewport(1280, 800);
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document,
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }).first());
}

const roof = (name: string) => page.getByRole("radio", { name, exact: true });

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

test("a building a ready roof made shows its roof pressed among five, and no ask", async () => {
  await opened(documentOf(ROOF));

  const group = page.getByRole("group", { name: "Dachform" }).first();

  await expect.element(group).toBeVisible();
  await expect.element(roof("Satteldach")).toBeChecked();

  await Promise.all(
    ["Walmdach", "Pultdach", "Flachdach", "Zeltdach"].map((name) =>
      expect.element(roof(name)).not.toBeChecked(),
    ),
  );

  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

test("a roof pressed changes the building at once, and the other roofs open behind Weitere Dachformen", async () => {
  await opened(documentOf(ROOF));
  await userEvent.click(roof("Walmdach"));

  await expect.element(roof("Walmdach")).toBeChecked();
  await expect.element(roof("Satteldach")).not.toBeChecked();
  await expect.element(roof("Mansarddach")).not.toBeInTheDocument();

  await userEvent.click(page.getByRole("button", { name: "Weitere Dachformen" }));
  await userEvent.click(roof("Mansarddach"));

  await expect.element(roof("Mansarddach")).toBeChecked();
  await expect.element(roof("Walmdach")).not.toBeChecked();
});

test("First drehen turns the ridge, and a roof without one cannot be turned", async () => {
  await opened(documentOf(ROOF));

  const turn = page.getByRole("button", { name: "First drehen" });

  await expect.element(turn).toBeEnabled();
  await userEvent.click(turn);
  // Still the same roof, turned; undo-able as one step.
  await expect.element(roof("Satteldach")).toBeChecked();

  await userEvent.click(roof("Zeltdach"));

  await expect.element(turn).toBeDisabled();
});

test("a building drawn by hand says Frei and offers no chooser", async () => {
  await opened(
    documentOf({
      op: "drawRectangle",
      corners: [
        [0, 0],
        [4, 3],
      ],
      eaveHeight: 3,
    }),
  );

  await expect.element(page.getByText("Frei", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("group", { name: "Dachform" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "First drehen" })).not.toBeInTheDocument();
});

test("a roof that would remove modules says how many and waits; Dach ändern goes, Dach behalten stays", async () => {
  await opened(
    documentOf(ROOF, TYPED, row([5, 6.5]), {
      op: "layRow",
      face: 12,
      start: [5, 1.5],
      end: [7, 1.5],
      orientation: "portrait",
    }),
  );
  await userEvent.click(roof("Pultdach"));

  const alert = page.getByRole("alert");

  await expect.element(alert).toBeVisible();
  expect(alert.element().textContent).toMatch(/^2\s+Module\s+liegen/u);
  // Nothing has changed yet.
  await expect.element(roof("Satteldach")).toBeChecked();

  await userEvent.click(page.getByRole("button", { name: "Dach behalten" }));

  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(roof("Satteldach")).toBeChecked();

  await userEvent.click(roof("Pultdach"));
  await userEvent.click(page.getByRole("button", { name: "Dach ändern" }));

  await expect.element(roof("Pultdach")).toBeChecked();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});
