// The next step in the editor (ADR 31 *The next step is offered*, #1027): a roof face picked on
// the Modules level offers Fläche füllen in a chip above the view bar; filled, Automatisch
// verdrahten, which takes the Strings level and lists the string it made. The chip alone is
// `NextStep.svelte.test.ts`, the controller's cases `next-step.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { fakeFrames, frames, realTimers, settle } from "../motion/clock.harness.ts";
import { chooseLevel, keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { DATASHEET } from "./modules.harness.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-03T00:00:00Z", warnings: [] }),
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

test("a roof face picked offers Fläche füllen, then Automatisch verdrahten, which strings it on the Strings level", async () => {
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
  await chooseLevel("Module");
  await userEvent.click(page.getByRole("button", { name: "Dachfläche 1" }));
  await frames(240);

  const chip = page.getByRole("toolbar", { name: "Nächster Schritt" });

  await chip.getByRole("button", { name: "Fläche füllen" }).click();
  await frames(4);
  await expect.element(chip.getByText(/Module ohne String/u)).toBeVisible();
  await chip.getByRole("button", { name: "Automatisch verdrahten" }).click();
  await frames(4);

  await expect.element(chip).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: /^String 1\b/u })).toBeVisible();
  await expect.element(page.getByRole("heading", { name: "Ohne String" })).not.toBeInTheDocument();
});
