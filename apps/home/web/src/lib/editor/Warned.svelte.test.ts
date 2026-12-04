// A warning on an object's page (ADR 35 *A warning*, #1028): under the value it names, else at the
// page's head, above its values. The list's rows are `InspectorLists.svelte.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import EditorModule from "../../../../../../packages/builder/src/editor/EditorModule.svelte";
import EditorSelection from "../../../../../../packages/builder/src/editor/EditorSelection.svelte";
import EditorStringPage from "../../../../../../packages/builder/src/editor/EditorStringPage.svelte";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

const ignored = (): void => {};

/** A Schleppgaube 2 m wide on the gabled house's south face, about x. */
const dormer = (x: number): Operation => ({
  op: "placeDormer",
  dormer: "schleppgaube",
  face: 11,
  middle: [x, 6],
  width: 2,
  depth: 2,
  eaveHeight: 1,
});

/** The gabled house with dormers 13 and 23, the second copied twice along the face: the last
 * copy, 43, lands off it and is selected, warned `off_face`. */
function offFace(): Editor {
  const engine = openEngine(wasm);

  const operations: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [0, 0],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 7,
    },
    dormer(1.5),
    dormer(4.5),
  ];

  for (const operation of operations) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  const editor = new Editor({
    engine: openEngine(wasm),
    clock: { now: () => 0, idle: ignored },
    store: { save: () => Promise.resolve({ appliesFrom: "2026-12-03T00:00:00Z", warnings: [] }) },
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    document,
  });

  editor.filter("dach");
  editor.select(23);
  editor.act("duplicate");
  editor.act("duplicate");

  return editor;
}

test("a warning that names no value of the page stands at its head, above its values", async () => {
  const editor = offFace();

  expect(editor.view.warnings).toEqual([{ code: "off_face", ids: [43, 11] }]);

  await render(EditorSelection, {
    view: editor.view,
    onact: ignored,
    onenter: ignored,
    onselect: ignored,
    ondrill: ignored,
    onhover: ignored,
  });

  const warning = page.getByText("Das liegt nicht auf der Dachfläche.");

  await expect.element(warning).toBeVisible();

  const [first] = document.querySelectorAll("p.text-warning, input");

  expect(first?.tagName).toBe("P");
});

test("a module's warning of no free input stands under its string", async () => {
  await render(EditorModule, {
    one: { id: 15, kind: "module" },
    restring: { strings: [{ id: 21, name: "Süd" }] },
    warnings: [{ code: "no_free_input", ids: [15] }],
    onenter: ignored,
  });

  const string = page.getByRole("button", { name: "String" });
  const warning = page.getByText("Kein Eingang des Wechselrichters ist frei.");

  await expect.element(warning).toBeVisible();
  expect(
    string.element().compareDocumentPosition(warning.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test("a string's warning of no free input stands under its inverter", async () => {
  const south = {
    id: 3,
    colour: "var(--chart-1)",
    count: 0,
    values: { kind: "string", name: "Süd", loss: 1, modules: [] },
  } as const;

  await render(EditorStringPage, {
    wiring: {
      inverters: [],
      onNoInput: [south],
      strings: [south],
      devices: [{ id: 1, name: "Deye", inputs: 2 }],
      types: [],
      unwired: [],
      unwiredFaces: [],
      unstrungOptimizers: [],
      circuits: [],
      unwiredMicroInverters: [],
      picked: 3,
      page: { id: 3, runs: [] },
    },
    warnings: [{ code: "no_free_input", ids: [3] }],
    onenter: ignored,
  });

  const inverter = page.getByText("Wechselrichter", { exact: true });
  const warning = page.getByText("Kein Eingang des Wechselrichters ist frei.");

  await expect.element(warning).toBeVisible();
  expect(
    inverter.element().compareDocumentPosition(warning.element()) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
