// The inspector's lists and typed numbers (#941): a level lists its objects, a row selects in the
// canvas and a click in the canvas drills to the object; a length, a position, a turn and an eave
// height typed are taken, a refused one says why. The controller's own cases are
// `inspector-lists.test.ts` and `inspector-numbers.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { press } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-28T00:00:00Z", warnings: [] }),
};

/** The document of an empty scene once `operations` ran. */
function documentOf(...operations: readonly Operation[]): string {
  const engine = openEngine(wasm);

  for (const operation of operations) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** A gabled house round the origin, 10 m by 8 m, its eaves 3 m high. */
const HOUSE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

async function opened(document: string): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

const field = (name: string) => page.getByRole("textbox", { name, exact: true });

/** Types `value` into the field `name` and leaves it. */
async function typed(name: string, value: string): Promise<void> {
  await userEvent.fill(field(name), value);
  await userEvent.keyboard("{Tab}");
}

afterEach(() => {
  localStorage.clear();
});

test("the Buildings level lists the house and its part; a row picked drills to it", async () => {
  await opened(documentOf(HOUSE));
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect.element(page.getByRole("button", { name: "Gebäude 1" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Baukörper 1" }));

  await expect.element(page.getByRole("heading", { name: "Baukörper 1" })).toBeVisible();
  await expect.element(field("Länge")).toHaveValue("10,00");
  await expect.element(field("Breite")).toHaveValue("8,00");

  // Back to the level, named on its button.
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect.element(page.getByRole("button", { name: "Baukörper 1" })).toBeVisible();
});

test("a click on the house in the canvas drills the level to its part", async () => {
  await opened(documentOf(HOUSE));
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onRoof = [-3, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onRoof) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);

  await expect.element(page.getByRole("heading", { name: "Baukörper 1" })).toBeVisible();
});

test("a length, a position, a turn and an eave height typed are each taken", async () => {
  await opened(documentOf(HOUSE));
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Baukörper 1" }));

  await typed("Länge", "12,5");

  await expect.element(field("Länge")).toHaveValue("12,50");
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();

  await typed("Ost", "3");

  await expect.element(field("Ost")).toHaveValue("3,00");

  await typed("Drehen um", "90");

  // A turn is no value of its own: the field shows 0 again, and the house runs north–south.
  await expect.element(field("Drehen um")).toHaveValue("0,0");
  await expect.element(field("Breite")).toHaveValue("12,50");

  await typed("Traufhöhe", "4");

  await expect.element(field("Traufhöhe")).toHaveValue("4,00");
});

test("a length the engine refuses changes nothing and the inspector says why", async () => {
  await opened(
    documentOf(
      {
        op: "drawRectangle",
        corners: [
          [-2, 2],
          [2, -1],
        ],
        eaveHeight: 3,
      },
      {
        op: "drawRectangle",
        corners: [
          [2.4, 2],
          [6, -1],
        ],
        eaveHeight: 3,
      },
    ),
  );
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  // Each building's part is its first: house A's comes first.
  await userEvent.click(page.getByRole("button", { name: "Baukörper 1" }).first());
  await typed("Länge", "5");

  await expect
    .element(page.getByRole("alert").getByText("Das Gebäude würde ein anderes berühren."))
    .toBeVisible();
  await expect.element(field("Länge")).toHaveValue("4,00");
});
