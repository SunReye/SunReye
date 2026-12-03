// What lies on the ground, in the inspector (#951, ADR 35): a ground surface's and a fence's finish
// from their toggles; a car place's loadpoint from the plant's, "Gerät fehlt" while it names none
// of them, its car's colour from a swatch and its body uploaded through the host, its bake after. The controller's
// own cases are `ground-items.test.ts` and `ground-edits.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Garage, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { chooseLevel, keepOpening, onDesktop, plusAdd } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { gpuOf, inSoftware } from "../../../../../../packages/builder/src/scene/quality.ts";

const wasm = await fetchWasm();

onDesktop();

const kept: string[] = [];

const store: Store = {
  save: ({ document }) => {
    kept.push(document);

    return Promise.resolve({ appliesFrom: "2026-11-29T00:00:00Z", warnings: [] });
  },
};

const BODY = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

/** Every body uploaded, and each body whose bake the core was asked for. */
const uploaded: Blob[] = [];
const bakesAsked: string[] = [];

const garage: Garage = {
  loadpoints: [{ id: 4, name: "Wallbox Garage" }],
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends a plain Blob.
  upload: (glb) => {
    uploaded.push(glb);

    return Promise.resolve({ body: BODY });
  },
  bakes: {
    has: (body) => {
      bakesAsked.push(body);

      // Held: the upload's bytes here are no GLB to bake.
      return Promise.resolve(true);
    },
    put: () => Promise.resolve(),
  },
};

/** A lawn (1), a car place (2) and a fence (3) on the ground. */
function ground(): string {
  const engine = openEngine(wasm);

  const added: readonly Operation[] = [
    { op: "add", object: { kind: "groundSurface" }, place: { ground: [-8, 8] } },
    { op: "add", object: { kind: "carPlace" }, place: { ground: [8, 8] } },
    { op: "add", object: { kind: "fence" }, place: { ground: [0, -8] } },
  ];

  for (const operation of added) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

async function opened(): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: ground(),
    garage,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await chooseLevel("Umgebung");
}

const lastSaved = async (): Promise<string> => {
  await userEvent.click(page.getByRole("button", { name: "Speichern", exact: true }));

  return kept.at(-1) ?? "";
};

afterEach(() => {
  localStorage.clear();
});

test("a ground surface's and a fence's finish from their toggles are saved", async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Bodenfläche 1" }));
  await userEvent.click(page.getByRole("radio", { name: "Kies" }));

  await expect.element(page.getByRole("radio", { name: "Kies" })).toBeChecked();

  await userEvent.click(page.getByRole("button", { name: "Umgebung", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Zaun 1" }));
  await userEvent.click(page.getByRole("radio", { name: "Metall" }));

  const saved = await lastSaved();

  expect(saved).toContain('"finish":"gravel"');
  expect(saved).toContain('"finish":"metal"');
});

test("a car place says its device is missing until one of the plant's loadpoints is chosen", async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Stellplatz 1" }));

  await expect.element(page.getByText("Gerät fehlt")).toBeVisible();

  await userEvent.click(page.getByRole("radio", { name: "Wallbox Garage" }));

  await expect.element(page.getByText("Gerät fehlt")).not.toBeInTheDocument();
  expect(await lastSaved()).toContain('"device":4');
});

test("a car's colour from a swatch and a body uploaded are saved", async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Stellplatz 1" }));
  await userEvent.click(page.getByRole("radio", { name: "Silber" }));
  await userEvent.upload(
    page.getByLabelText("Eigenes Modell hochladen"),
    new File([new Uint8Array([0x67, 0x6c, 0x54, 0x46])], "car.glb", { type: "model/gltf-binary" }),
  );

  await expect.element(page.getByText("Eigenes Modell")).toBeVisible();
  expect(uploaded).toHaveLength(1);

  // The upload's bake follows it, where the browser draws on a GPU (BodyBake.svelte.test.ts).
  const gl = document.createElement("canvas").getContext("webgl2");

  await expect.poll(() => bakesAsked).toEqual(gl === null || inSoftware(gpuOf(gl)) ? [] : [BODY]);

  const saved = await lastSaved();

  expect(saved).toContain('"colour":"#b9bcc0"');
  expect(saved).toContain(`"body":"${BODY}"`);
});

test("the Surroundings list adds an obstacle from its own section, and it is saved", async () => {
  await opened();

  await plusAdd("Laubbaum");

  expect(await lastSaved()).toContain('"crown":"broadleaf"');
});
