// Lay row in the editor (#957, ADR 31): at the Modules level a roof face picked from the list, P
// chooses Lay row and a tap on the face lays a module, drawn, one unsaved step, and its field is
// listed; Fill face and Clear face from the inspector (#958), and what Fill face lays by (#910).
// The controller's own cases are
// `lay-row.test.ts` and `face-modules.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { fakeFrames, frames, realTimers, settle } from "../motion/clock.harness.ts";
import { keepOpening, onCanvas, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { DATASHEET } from "./modules.harness.ts";
import { press } from "./pointer.harness.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-29T00:00:00Z", warnings: [] }),
};

/** A gabled house round the origin, 10 m by 8 m, and one module type. */
function typed(): string {
  const engine = openEngine(wasm);

  const operations: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [-5, -4],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 6,
    },
    { op: "addType", type: { kind: "module", ...DATASHEET } },
  ];

  for (const operation of operations) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

afterEach(() => {
  realTimers();
  localStorage.clear();
});

test("a tap in Lay row on the roof face picked lays a module, and its field is listed", async () => {
  keepOpening();
  fakeFrames();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: typed(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Module", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Dachfläche 1" }));
  // The roof view's flight played out: the face fills the canvas's middle.
  await frames(240);
  await userEvent.keyboard("p");

  await expect
    .element(page.getByRole("button", { name: "Reihe legen" }))
    .toHaveAttribute("aria-pressed", "true");

  await press("mouse", [onCanvas(0.5, 0.5)]);
  await frames(4);

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();

  await userEvent.click(page.getByRole("button", { name: "Module", exact: true }));

  await expect.element(page.getByRole("button", { name: "Modulfeld 1" })).toBeVisible();
});

test("a roof face picked at the Modules level is filled and cleared from the inspector", async () => {
  keepOpening();
  fakeFrames();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: typed(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Module", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Dachfläche 1" }));
  await userEvent.click(page.getByRole("button", { name: "Dachfläche füllen" }));
  await userEvent.click(page.getByRole("button", { name: "Dachfläche leeren" }));

  await expect
    .element(page.getByRole("button", { name: "Dachfläche leeren" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test("a roof face's inspector sets the orientation, gap, rows and margin Fill face lays by", async () => {
  keepOpening();
  fakeFrames();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: typed(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Module", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Dachfläche 1" }));
  await userEvent.click(page.getByRole("radio", { name: "Quer" }));
  await userEvent.click(page.getByRole("radio", { name: "Zentriert" }));

  const gap = page.getByRole("textbox", { name: "Abstand der Module" });

  await userEvent.fill(gap, "1");
  await userEvent.keyboard("{Enter}");

  // Under 2 cm is 2 cm.
  await expect.element(gap).toHaveValue("2");

  await userEvent.fill(page.getByRole("textbox", { name: "Freihalteabstand" }), "30");
  await userEvent.keyboard("{Enter}");
  await userEvent.click(page.getByRole("button", { name: "Dachfläche füllen" }));

  // The face holds its field now: its orientation is the field's, offered on the field's page.
  await expect.element(page.getByRole("radio", { name: "Quer" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("radio", { name: "Zentriert" })).toBeChecked();
  await expect.element(page.getByRole("textbox", { name: "Freihalteabstand" })).toHaveValue("30");
});
