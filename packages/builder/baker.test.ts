// The bake after a Save (ADR 35 Occlusion bake): the saving browser bakes the kept scene on its
// GPU and uploads it under its key, quietly; a browser in software, a key the core holds already
// or a scene edited since bakes nothing, and a failure says nothing.
import { expect, test } from "bun:test";
import { Baker, type Bakes, type Baking } from "./src/editor/baker.ts";
import { BAKE_SIDE, GROUND_SIDE, type BakeProgress } from "./src/scene/occlusion-bake.ts";

const KEY = "ab".repeat(32);

interface Setting {
  readonly software?: boolean;
  /** The core holds a bake for the key already. */
  readonly stored?: boolean;
  /** The scene's key when the bake begins. */
  readonly current?: string | undefined;
  readonly failing?: "has" | "bake" | "put";
}

const fails = (): Promise<never> => Promise.reject(new TypeError("Failed to fetch"));

/** The core's bakes: each key asked for and each put noted. */
function core({ stored = false, failing }: Setting) {
  const asked: string[] = [];
  const put: string[] = [];
  const pngs: Uint8Array[] = [];

  const bakes: Bakes = {
    has: (key) => {
      asked.push(key);

      return failing === "has" ? fails() : Promise.resolve(stored);
    },
    put: (key, png) => {
      if (failing === "put") return fails();

      put.push(key);
      pngs.push(png);

      return Promise.resolve();
    },
  };

  return { bakes, asked, put, pngs };
}

/** A canvas that bakes a plain map, noting the frame watch's holds and any bake begun over another. */
function canvas({ software = false, current = KEY, failing }: Setting) {
  const noted = { bakes: 0, holds: 0, heldWhileBaking: false, busy: false, overlapped: false };

  const baking: Baking = {
    software: () => software,
    key: () => current,
    hold: () => {
      noted.holds += 1;

      return () => {
        noted.holds -= 1;
      };
    },
    bake: async () => {
      noted.bakes += 1;
      noted.heldWhileBaking = noted.holds > 0;
      noted.overlapped ||= noted.busy;
      noted.busy = true;
      await Promise.resolve();
      noted.busy = false;

      if (failing === "bake") throw new Error("The GPU was lost during the occlusion bake.");

      return {
        map: new Uint8Array(BAKE_SIDE * BAKE_SIDE).fill(200),
        ground: new Uint8Array(GROUND_SIDE * GROUND_SIDE).fill(200),
        fingerprint: "cd".repeat(32),
      };
    },
  };

  return { baking, noted };
}

function fake(setting: Setting = {}) {
  const { bakes, asked, put, pngs } = core(setting);
  const { baking, noted } = canvas(setting);

  return {
    baker: new Baker(bakes, baking),
    asked,
    put,
    pngs,
    baked: () => noted.bakes,
    held: () => noted.holds > 0,
    heldWhileBaking: () => noted.heldWhileBaking,
    overlapped: () => noted.overlapped,
  };
}

test("a kept scene is baked once and its PNG uploaded under its key, the frame watch held while it bakes", async () => {
  const { baker, put, pngs, baked, held, heldWhileBaking } = fake();

  await baker.bake(KEY);

  expect(baked()).toBe(1);
  expect(put).toEqual([KEY]);
  // A PNG: its signature.
  expect([...(pngs[0]?.subarray(1, 4) ?? [])]).toEqual([0x50, 0x4e, 0x47]);
  expect(heldWhileBaking()).toBe(true);
  expect(held()).toBe(false);
});

test("a browser that draws in software asks nothing and bakes nothing", async () => {
  const { baker, asked, put, baked } = fake({ software: true });

  await baker.bake(KEY);

  expect([asked, put, baked()]).toEqual([[], [], 0]);
});

test("a key the core already holds is not baked again", async () => {
  const { baker, asked, put, baked } = fake({ stored: true });

  await baker.bake(KEY);

  expect([asked, put, baked()]).toEqual([[KEY], [], 0]);
});

test("a scene edited since the Save is not the key's, and is not baked", async () => {
  const { baker, put, baked } = fake({ current: "ef".repeat(32) });

  await baker.bake(KEY);

  expect([put, baked()]).toEqual([[], 0]);
});

test("a failed ask, bake or upload says nothing and lets the frame watch go", async () => {
  for (const failing of ["has", "bake", "put"] as const) {
    const { baker, held } = fake({ failing });

    // Resolves, or the test fails on its rejection.
    // oxlint-disable-next-line no-await-in-loop -- one case at a time.
    await baker.bake(KEY);
    expect(held()).toBe(false);
  }
});

test("bakes asked for together run one after the other", async () => {
  const { baker, baked, overlapped } = fake();

  await Promise.all([baker.bake(KEY), baker.bake(KEY)]);

  expect(baked()).toBe(2);
  expect(overlapped()).toBe(false);
});

test("a body's bake waits for a scene's bake under way: one GPU, whichever Baker asks", async () => {
  const shared = { busy: false, overlapped: false };

  const baker = (): Baker => {
    const { baking } = canvas({});

    return new Baker(core({}).bakes, {
      ...baking,
      bake: async () => {
        shared.overlapped ||= shared.busy;
        shared.busy = true;
        await Promise.resolve();
        await Promise.resolve();
        shared.busy = false;

        return {
          map: new Uint8Array(BAKE_SIDE * BAKE_SIDE).fill(200),
          ground: new Uint8Array(GROUND_SIDE * GROUND_SIDE).fill(200),
          fingerprint: "cd".repeat(32),
        };
      },
    });
  };

  await Promise.all([baker().bake(KEY), baker().bake(KEY)]);

  expect(shared.overlapped).toBe(false);
});

test("run reports pass progress, holds the frame watch and uploads when not aborted", async () => {
  const { bakes, put } = core({});
  const { baking, noted } = canvas({});
  const seen: BakeProgress[] = [];

  const baker = new Baker(bakes, {
    ...baking,
    bake: async (options) => {
      options?.onProgress?.({ done: 0, total: 2 });
      await Promise.resolve();
      options?.onProgress?.({ done: 1, total: 2 });
      await Promise.resolve();
      options?.onProgress?.({ done: 2, total: 2 });

      return baking.bake(options);
    },
  });

  expect(await baker.needs(KEY)).toBe(true);
  await baker.run(KEY, {
    onProgress: (progress) => {
      seen.push(progress);
    },
  });

  expect(seen).toEqual([
    { done: 0, total: 2 },
    { done: 1, total: 2 },
    { done: 2, total: 2 },
  ]);
  expect(put).toEqual([KEY]);
  expect(noted.heldWhileBaking).toBe(true);
  expect(noted.holds).toBe(0);
});

test("run aborted mid-bake stops, releases the frame watch and uploads nothing", async () => {
  const { bakes, put } = core({});
  const { baking, noted } = canvas({});
  const controller = new AbortController();
  let passes = 0;

  const baker = new Baker(bakes, {
    ...baking,
    bake: async (options) => {
      for (let i = 0; i < 4; i++) {
        options?.signal?.throwIfAborted();
        passes += 1;
        options?.onProgress?.({ done: passes, total: 4 });
        // oxlint-disable-next-line no-await-in-loop -- one pass at a time.
        await Promise.resolve();
      }

      return baking.bake(options);
    },
  });

  await baker.run(KEY, {
    signal: controller.signal,
    onProgress: ({ done }) => {
      if (done === 2) controller.abort();
    },
  });

  expect(passes).toBe(2);
  expect(put).toEqual([]);
  expect(noted.holds).toBe(0);
});
