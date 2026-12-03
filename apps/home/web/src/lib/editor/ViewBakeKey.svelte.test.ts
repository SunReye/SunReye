// A read-only view asks for the occlusion bake of its scene's key (ADR 35 Occlusion bake).
import { expect, test } from "vitest";
import { openEngine } from "@sunreye/scene";
import { viewed } from "../../../../../../packages/builder/src/editor/viewing.ts";
import { stored as storedHouse, wasm } from "./canvas.harness.ts";

test("a view asks for the bake of its scene's key", async () => {
  const saved = storedHouse();
  const engine = openEngine(wasm);
  const asked: string[] = [];

  engine.load(saved);

  const view = viewed(document.createElement("canvas"), {
    wasm,
    document: saved,
    kept: "sunreye.test.view",
    bake: (key) => {
      asked.push(key);

      // Bytes that are no bake: the view draws live occlusion.
      return Promise.resolve(new ArrayBuffer(0));
    },
  });

  expect(view).toBeInstanceOf(Object);
  await expect.poll(() => asked).toEqual([engine.bakeKey()]);

  if (view instanceof Object) view.stop();
});
