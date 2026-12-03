// The bake after a Save (ADR 35 *Who bakes*, #1052): asks "Szene backen?" in a dialog on desktop
// only when the saved scene has no bake on the core yet and the browser draws on a GPU; Yes shows
// pass progress and uploads once; Abbrechen stops between passes and uploads nothing; No uploads
// nothing and the next changing Save asks again.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, type Store } from "@sunreye/builder/editor";
import { bakeKeyOf, openEngine } from "@sunreye/scene";
import { gpuOf, inSoftware } from "../../../../../../packages/builder/src/scene/quality.ts";
import { closed } from "../motion/animations.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { onCanvas, onDesktop, stored, wasm } from "./canvas.harness.ts";
import { press } from "./pointer.harness.ts";

onDesktop();

afterEach(() => {
  vi.restoreAllMocks();
});

const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;
const UNMASKED_RENDERER_WEBGL = 0x9246;

interface BakeStore extends Store {
  readonly saved: string[];
  readonly asked: string[];
  readonly put: [string, Uint8Array][];
}

/** A store that keeps every Save and holds `existing` bakes, noting each ask and upload. */
function baking(existing: readonly string[] = []): BakeStore {
  const saved: string[] = [];
  const asked: string[] = [];
  const put: [string, Uint8Array][] = [];

  return {
    saved,
    asked,
    put,
    save: ({ document }) => {
      saved.push(document);

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
    bakes: {
      has: (key) => {
        asked.push(key);

        return Promise.resolve(existing.includes(key));
      },
      put: (key, png) => {
        put.push([key, png]);

        return Promise.resolve();
      },
    },
  };
}

/** Whether this browser draws WebGL in software. */
function software(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");

  return gl === null || inSoftware(gpuOf(gl));
}

/** Yields one task turn so queued promises and callbacks after Save have run. */
function nextTurn(): Promise<void> {
  return new Promise((queued) => {
    const { port1, port2 } = new MessageChannel();

    port1.addEventListener(
      "message",
      () => {
        queued();
      },
      { once: true },
    );
    port1.start();
    port2.postMessage(null);
  });
}

function keyOf(document: string): string {
  const engine = openEngine(wasm);

  engine.load(document);

  return bakeKeyOf(engine) ?? "";
}

async function openEditor(store: Store, document: string): Promise<void> {
  await render(Editor, {
    wasm,
    store,
    filters: FILTERS,
    document,
    refusal: (code: string) => code,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

const askDialog = () => page.getByRole("dialog", { name: "Szene backen?" });
const bakingDialog = () => page.getByRole("dialog", { name: "Szene wird gebacken …" });

test("a Save without a stored bake asks in a desktop dialog; Yes shows rising progress, uploads once and closes", async () => {
  const store = baking();
  const document = stored();
  const key = keyOf(document);

  await openEditor(store, document);
  await userEvent.keyboard("{Control>}s{/Control}");
  await expect.poll(() => store.saved).toHaveLength(1);

  if (software()) {
    await nextTurn();
    expect([store.asked, store.put, askDialog().query()]).toEqual([[], [], null]);

    return;
  }

  await expect.element(askDialog()).toBeVisible();
  await expect.element(askDialog()).toHaveAttribute("data-slot", "dialog-content");
  expect(store.put).toEqual([]);

  const values: number[] = [];

  await askDialog().getByRole("button", { name: "Backen", exact: true }).click();
  await expect.element(bakingDialog()).toBeVisible();

  const bar = bakingDialog().getByRole("progressbar", { name: "Fortschritt beim Backen" });

  await expect
    .poll(() => {
      const now = Number(bar.query()?.getAttribute("aria-valuenow") ?? -1);

      if (now >= 0 && values.at(-1) !== now) values.push(now);

      return store.put.length;
    })
    .toBe(1);

  await closed(bakingDialog());

  const [[putKey, png] = ["", new Uint8Array()]] = store.put;
  const text = new TextDecoder().decode(png.subarray(0, 200));

  expect(store.asked).toEqual([key]);
  expect(putKey).toBe(key);
  expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(text).toMatch(/tEXtsunreye-atlas\0[0-9a-f]{64}/u);
  expect(values.some((v) => v > 0)).toBe(true);
});

test("a Save whose key the core already holds does not ask", async () => {
  const document = stored();
  const key = keyOf(document);
  const store = baking([key]);

  await openEditor(store, document);
  await userEvent.keyboard("{Control>}s{/Control}");
  await expect.poll(() => store.saved).toHaveLength(1);
  await nextTurn();

  expect(askDialog().query()).toBeNull();
  expect(store.put).toEqual([]);
});

test("a software browser is never asked and never checks the core", async () => {
  // oxlint-disable-next-line typescript/unbound-method -- bound via call on each context below.
  const original = WebGL2RenderingContext.prototype.getParameter;

  vi.spyOn(WebGL2RenderingContext.prototype, "getParameter").mockImplementation(function (
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- WebGL2RenderingContext's own `this`.
    this: WebGL2RenderingContext,
    pname: number,
  ) {
    if (pname === UNMASKED_RENDERER_WEBGL) return "Google SwiftShader";

    // oxlint-disable-next-line typescript/no-unsafe-return -- WebGL2RenderingContext.getParameter's DOM return type is any.
    return original.call(this, pname);
  });

  const store = baking();

  await openEditor(store, stored());
  await userEvent.keyboard("{Control>}s{/Control}");
  await expect.poll(() => store.saved).toHaveLength(1);
  await nextTurn();

  expect(askDialog().query()).toBeNull();
  expect(store.asked).toEqual([]);
  expect(store.put).toEqual([]);
});

test("Abbrechen mid-bake stops the passes, closes and uploads nothing", async () => {
  if (software()) return;

  const store = baking();

  await openEditor(store, stored());
  await userEvent.keyboard("{Control>}s{/Control}");
  await expect.element(askDialog()).toBeVisible();

  await askDialog().getByRole("button", { name: "Backen", exact: true }).click();
  await expect.element(bakingDialog()).toBeVisible();

  const bar = bakingDialog().getByRole("progressbar", { name: "Fortschritt beim Backen" });

  await expect
    .poll(() => Number(bar.query()?.getAttribute("aria-valuenow") ?? 0))
    .toBeGreaterThan(0);
  await bakingDialog().getByRole("button", { name: "Abbrechen" }).click();
  await closed(bakingDialog());
  await nextTurn();

  expect(store.put).toEqual([]);
});

test("No uploads nothing and the next changing Save asks again", async () => {
  if (software()) return;

  const store = baking();

  await openEditor(store, stored());
  await userEvent.keyboard("{Control>}s{/Control}");
  await expect.element(askDialog()).toBeVisible();

  await askDialog().getByRole("button", { name: "Nicht backen" }).click();
  await closed(askDialog());
  expect(store.put).toEqual([]);

  // Draw a second building so the scene's bake key changes, then Save again.
  await userEvent.keyboard("b");
  await press("mouse", [onCanvas(0.7, 0.6)]);
  await press("mouse", [onCanvas(0.85, 0.6)]);
  await press("mouse", [onCanvas(0.85, 0.75)]);
  await userEvent.keyboard("{Control>}s{/Control}");

  await expect.poll(() => store.saved).toHaveLength(2);
  await expect.element(askDialog()).toBeVisible();
  expect(store.put).toEqual([]);
});
