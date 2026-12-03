// The interactive bake prompt after a Save (ADR 35 *Who bakes*, #1052): asks once the saved
// scene lacks a bake on a GPU browser, shows progress on Yes, stops and uploads nothing on
// Abbrechen, No or failure, and asks again on the next changing Save.
import { expect, test } from "bun:test";
import { BakePrompt, type BakeState } from "./src/editor/bake-prompt.ts";
import { Baker, type Bakes, type Baking } from "./src/editor/baker.ts";
import { BAKE_SIDE, GROUND_SIDE } from "./src/scene/occlusion-bake.ts";

const KEY = "ab".repeat(32);
const NEXT = "cd".repeat(32);

const STORED = {
  map: new Uint8Array(BAKE_SIDE * BAKE_SIDE).fill(200),
  ground: new Uint8Array(GROUND_SIDE * GROUND_SIDE).fill(200),
  fingerprint: "ef".repeat(32),
};

interface Deferred {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
}

function deferred(): Deferred {
  let resolve!: () => void;

  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

interface Setting {
  readonly software?: boolean;
  readonly stored?: readonly string[];
  readonly failing?: "has" | "bake" | "put";
  readonly passes?: number;
}

function fakeBakes(setting: Readonly<Setting>) {
  const asked: string[] = [];
  const put: string[] = [];

  const bakes: Bakes = {
    has: (key) => {
      asked.push(key);

      if (setting.failing === "has") return Promise.reject(new TypeError("Failed to fetch"));

      return Promise.resolve(setting.stored?.includes(key) ?? false);
    },
    put: (key) => {
      if (setting.failing === "put") return Promise.reject(new TypeError("Failed to fetch"));

      put.push(key);

      return Promise.resolve();
    },
  };

  return { bakes, asked, put };
}

function fakeBaking(setting: Readonly<Setting>) {
  let current: string | undefined = KEY;
  let ran = 0;
  let gate: Deferred | undefined;
  const total = setting.passes ?? 3;

  const baking: Baking = {
    software: () => setting.software ?? false,
    key: () => current,
    hold: () => () => {},
    bake: async (options) => {
      options?.signal?.throwIfAborted();
      options?.onProgress?.({ done: 0, total });

      for (let i = 1; i <= total; i++) {
        options?.signal?.throwIfAborted();
        ran += 1;
        options?.onProgress?.({ done: i, total });

        if (gate === undefined) {
          // oxlint-disable-next-line no-await-in-loop -- one pass at a time.
          await Promise.resolve();
        } else {
          // oxlint-disable-next-line no-await-in-loop -- paused by the test between passes.
          await gate.promise;
          gate = undefined;
        }
      }

      if (setting.failing === "bake") throw new Error("The GPU was lost.");

      return STORED;
    },
  };

  return {
    baking,
    ran: () => ran,
    editTo: (key: string | undefined) => {
      current = key;
    },
    pauseNextPass: () => {
      gate = deferred();

      return gate;
    },
  };
}

function harness(setting: Readonly<Setting> = {}) {
  const { bakes, asked, put } = fakeBakes(setting);
  const { baking, ran, editTo, pauseNextPass } = fakeBaking(setting);
  const states: (BakeState | undefined)[] = [];
  const prompt = new BakePrompt(new Baker(bakes, baking));

  prompt.listen((state) => {
    states.push(state);
  });

  return { prompt, asked, put, states, ran, editTo, pauseNextPass };
}

test("a saved scene without a bake on a GPU asks; one already stored or in software does not", async () => {
  const fresh = harness();

  await fresh.prompt.offer(KEY);
  expect(fresh.prompt.state).toEqual({ state: "asking" });
  expect(fresh.asked).toEqual([KEY]);

  const stored = harness({ stored: [KEY] });

  await stored.prompt.offer(KEY);
  expect(stored.prompt.state).toBeUndefined();
  expect(stored.asked).toEqual([KEY]);

  const soft = harness({ software: true });

  await soft.prompt.offer(KEY);
  expect(soft.prompt.state).toBeUndefined();
  expect(soft.asked).toEqual([]);
});

test("Yes shows rising progress, uploads once and closes", async () => {
  const h = harness({ passes: 3 });

  await h.prompt.offer(KEY);
  await h.prompt.accept();

  expect(h.states).toEqual([
    { state: "asking" },
    { state: "baking", done: 0, total: 0 },
    { state: "baking", done: 0, total: 3 },
    { state: "baking", done: 1, total: 3 },
    { state: "baking", done: 2, total: 3 },
    { state: "baking", done: 3, total: 3 },
    undefined,
  ]);
  expect(h.put).toEqual([KEY]);
  expect(h.prompt.state).toBeUndefined();
});

test("Abbrechen mid-bake stops the passes, closes and uploads nothing", async () => {
  const h = harness({ passes: 5 });

  await h.prompt.offer(KEY);

  const gate = h.pauseNextPass();
  const running = h.prompt.accept();

  // Wait until pass 1 has run and hit the gate.
  await Promise.resolve();
  await Promise.resolve();
  expect(h.prompt.state).toEqual({ state: "baking", done: 1, total: 5 });

  h.prompt.cancel();
  expect(h.prompt.state).toBeUndefined();

  gate.resolve();
  await running;

  expect(h.ran()).toBe(1);
  expect(h.put).toEqual([]);
});

test("No uploads nothing and the next changing Save asks again", async () => {
  const h = harness();

  await h.prompt.offer(KEY);
  h.prompt.decline();

  expect(h.prompt.state).toBeUndefined();
  expect(h.put).toEqual([]);

  h.editTo(NEXT);
  await h.prompt.offer(NEXT);
  expect(h.prompt.state).toEqual({ state: "asking" });
});

test("a failure during has, bake or put closes silently and uploads nothing", async () => {
  for (const failing of ["has", "bake", "put"] as const) {
    const h = harness({ failing });

    // oxlint-disable-next-line no-await-in-loop -- one case at a time.
    await h.prompt.offer(KEY);

    if (failing !== "has") {
      expect(h.prompt.state).toEqual({ state: "asking" });
      // oxlint-disable-next-line no-await-in-loop -- one case at a time.
      await h.prompt.accept();
    }

    expect(h.prompt.state).toBeUndefined();
    expect(h.put).toEqual([]);
  }
});

test("stop aborts an in-flight bake and closes", async () => {
  const h = harness({ passes: 4 });

  await h.prompt.offer(KEY);

  const gate = h.pauseNextPass();
  const running = h.prompt.accept();

  await Promise.resolve();
  await Promise.resolve();

  h.prompt.stop();
  expect(h.prompt.state).toBeUndefined();

  gate.resolve();
  await running;

  expect(h.put).toEqual([]);
});
