// A car body's bake after its upload (ADR 35 *Cars*): the browser that uploads a GLB bakes it on
// its GPU and stores the bake under the body's id; one the core holds already is not baked again,
// and a browser that draws in software bakes none.
import { expect, test } from "vitest";
import { bakeBody } from "../../../../../../packages/builder/src/editor/body-bake.ts";
import { DEFAULT_BODY } from "../../../../../../packages/builder/src/editor/default-car.ts";
import { uploadBody } from "../../../../../../packages/builder/src/editor/garage.ts";
import { CAR, layCar } from "../../../../../../packages/builder/src/editor/car-bake.ts";
import { parsed } from "../../../../../../packages/builder/src/editor/bodies.ts";
import carUrl from "../../../../../../packages/builder/src/editor/car.glb?url";
import { decoded, fingerprint } from "../../../../../../packages/builder/src/scene/bake-file.ts";
import { gpuOf, inSoftware } from "../../../../../../packages/builder/src/scene/quality.ts";

const BODY = "ab".repeat(32);

/** Whether this browser draws WebGL in software. */
function software(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");

  return gl === null || inSoftware(gpuOf(gl));
}

/** Bakes the core holds, `held` among them, and what was asked of it and put. */
function bakes(held: readonly string[] = []) {
  const asked: string[] = [];
  const stored: [string, Uint8Array][] = [];

  return {
    asked,
    stored,
    has: (id: string) => {
      asked.push(id);

      return Promise.resolve(held.includes(id));
    },
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the bytes as they are sent.
    put: (id: string, png: Uint8Array) => {
      stored.push([id, png]);

      return Promise.resolve();
    },
  };
}

test("an uploaded body's bake is put under its id, of the atlas a view lays; in software none", async () => {
  const glb = await (await fetch(carUrl)).blob();
  const core = bakes();

  await bakeBody(glb, BODY, core);

  if (software()) {
    expect([core.asked, core.stored]).toEqual([[], []]);

    return;
  }

  const [[id, png] = ["", new Uint8Array()]] = core.stored;
  const bake = await decoded(png.slice().buffer, CAR);

  expect(id).toBe(BODY);
  expect(bake?.fingerprint).toBe(await fingerprint(layCar(await parsed(await glb.arrayBuffer()))));
});

test("a body whose bake the core holds is not baked again, and bytes that are no GLB bake none", async () => {
  const held = bakes([BODY]);
  const broken = bakes();

  await bakeBody(await (await fetch(carUrl)).blob(), BODY, held);
  await bakeBody(new Blob([new Uint8Array([0x67, 0x6c])]), BODY, broken);

  expect([held.stored, broken.stored]).toEqual([[], []]);
});

test("the shipped body uploaded as it is bakes nothing: its bake ships with it", async () => {
  const core = bakes();

  await uploadBody(
    {
      loadpoints: [],
      upload: () => Promise.resolve({ body: DEFAULT_BODY }),
      bakes: core,
    },
    await (await fetch(carUrl)).blob(),
  );
  // Every task the upload queued has run.
  await new Promise((queued) => {
    const { port1, port2 } = new MessageChannel();

    port1.addEventListener("message", queued, { once: true });
    port1.start();
    port2.postMessage(null);
  });

  expect(core.asked).toEqual([]);
});
