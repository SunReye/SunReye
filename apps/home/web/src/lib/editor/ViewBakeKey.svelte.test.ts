// A read-only view asks for the occlusion bake of its scene's key (ADR 35 Occlusion bake).
import { expect, test } from "vitest";
import { openEngine } from "@sunreye/scene";
import { baked } from "../../../../../../packages/builder/src/editor/bake-after-save.ts";
import { ShownBake } from "../../../../../../packages/builder/src/editor/baked.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { shownBake, viewed } from "../../../../../../packages/builder/src/editor/viewing.ts";
import { encoded } from "../../../../../../packages/builder/src/scene/bake-file.ts";
import { done, RECTANGLE_HOUSE, stored as storedHouse, wasm } from "./canvas.harness.ts";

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

test("the bake the view reads for its key is drawn: live occlusion off", async () => {
  const engine = openEngine(wasm);
  const renderer = new Renderer(document.createElement("canvas"));

  renderer.show(done(engine.apply(RECTANGLE_HOUSE)));

  const { map, fingerprint } = await baked(renderer);
  const png = (await encoded(map, fingerprint)).slice().buffer;
  const bake = new ShownBake(renderer);
  const asked: string[] = [];

  await shownBake(bake, engine, (key) => {
    asked.push(key);

    return Promise.resolve(png);
  });

  expect(asked).toEqual([engine.bakeKey()]);
  expect(renderer.baking().studio.occlusion).toBe(false);

  bake.stop();
  renderer.dispose();
});
