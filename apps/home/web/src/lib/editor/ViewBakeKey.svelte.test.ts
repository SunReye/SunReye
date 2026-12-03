// A read-only view asks for the occlusion bake of its scene's key and draws it (ADR 35 Occlusion
// bake), and reads from it how much sky a car standing on the ground sees (ADR 35 *Cars*).
import { expect, test } from "vitest";
import { openEngine } from "@sunreye/scene";
import { Box3 } from "three";
import { baked } from "../../../../../../packages/builder/src/editor/bake-after-save.ts";
import { ShownBake } from "../../../../../../packages/builder/src/editor/baked.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { shownBake, viewed } from "../../../../../../packages/builder/src/editor/viewing.ts";
import carUrl from "../../../../../../packages/builder/src/editor/car.glb?url";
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

test("the bake tells the sky a car standing there sees: less at the house's foot than in the open", async () => {
  const engine = openEngine(wasm);
  const renderer = new Renderer(document.createElement("canvas"));

  renderer.show(done(engine.apply(RECTANGLE_HOUSE)));

  const { map, fingerprint } = await baked(renderer);
  const bake = new ShownBake(renderer);

  expect(bake.sky(0, 0)).toBeUndefined();

  await bake.show((await encoded(map, fingerprint)).slice().buffer);

  const house = new Box3().setFromObject(renderer.baking().model.group);
  const z = (house.min.z + house.max.z) / 2;
  const foot = bake.sky(house.max.x + 0.1, z) ?? 1;
  const open = bake.sky(house.max.x + 2.8, z) ?? 0;

  expect(open).toBeGreaterThan(0.9);
  expect(foot).toBeLessThan(open * 0.85);

  bake.stop();
  renderer.dispose();
});

test("a view parks a car of an uploaded body and asks for that body's own bake", async () => {
  const engine = openEngine(wasm);
  const body = "ab".repeat(32);
  const asked: string[] = [];

  done(engine.apply(RECTANGLE_HOUSE));
  done(
    engine.apply({
      op: "add",
      object: { kind: "carPlace", device: 4, body },
      place: { ground: [8, 0] },
    }),
  );

  const saved = engine.save();

  if (saved instanceof Object) throw new TypeError(saved.refused.code);

  const view = viewed(document.createElement("canvas"), {
    wasm,
    document: saved,
    kept: "sunreye.test.view",
    bodyBake: (id) => {
      asked.push(id);

      return Promise.resolve(new ArrayBuffer(0));
    },
  });

  if (!(view instanceof Object)) throw new TypeError(view);

  view.park(new Set([4]), async () => (await fetch(carUrl)).arrayBuffer());
  await expect.poll(() => asked).toEqual([body]);
  view.stop();
});
