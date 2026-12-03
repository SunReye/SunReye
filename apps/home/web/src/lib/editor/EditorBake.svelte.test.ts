// The bake after a Save (ADR 35 Occlusion bake): the editor that saved bakes the kept scene on
// its canvas's GPU and puts it under the scene's key, after the Save answered; a browser that
// draws in software asks for nothing.
import "../../app.css";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { gpuOf, inSoftware } from "../../../../../../packages/builder/src/scene/quality.ts";
import { settle } from "../motion/clock.harness.ts";
import { onDesktop, stored, wasm } from "./canvas.harness.ts";

onDesktop();

const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;

/** A store that keeps every Save and holds no bake, noting each bake asked for and put. */
function baking(): Store & {
  readonly saved: string[];
  readonly asked: string[];
  readonly put: [string, Uint8Array][];
} {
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

        return Promise.resolve(false);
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

test("a Save is followed by one upload of the kept scene's bake under its key; in software by none", async () => {
  const store = baking();
  const document = stored();
  const engine = openEngine(wasm);

  engine.load(document);

  const key = engine.bakeKey();

  await render(Editor, {
    wasm,
    store,
    filters: FILTERS,
    document,
    refusal: (code: string) => code,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);

  await userEvent.keyboard("{Control>}s{/Control}");

  await expect.poll(() => store.saved).toHaveLength(1);

  if (software()) {
    // The Save answered and every task it queued ran: a bake would have asked by now.
    await expect.element(page.getByRole("status")).not.toBeInTheDocument();
    await new Promise((queued) => {
      const { port1, port2 } = new MessageChannel();

      port1.addEventListener("message", queued, { once: true });
      port1.start();
      port2.postMessage(null);
    });

    expect([store.asked, store.put]).toEqual([[], []]);

    return;
  }

  await expect.poll(() => store.put).toHaveLength(1);

  const [[putKey, png] = ["", new Uint8Array()]] = store.put;
  const text = new TextDecoder().decode(png.subarray(0, 200));

  expect(store.asked).toEqual([key]);
  expect(putKey).toBe(key);
  expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(text).toMatch(/tEXtsunreye-atlas\0[0-9a-f]{64}/u);
});
