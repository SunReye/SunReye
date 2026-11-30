import { expect, test } from "bun:test";
import { deal, domWorkers, mergeTimes, picked, shardCount } from "./components.ts";

const scene = (file: string, ms: number) => ({ file, ms, scene: true });
const dom = (file: string, ms: number) => ({ file, ms, scene: false });

test("the scene files, which run one at a time, are dealt by their time across the shards", () => {
  const plan = deal(
    [scene("a", 90), scene("b", 60), scene("c", 50), scene("d", 40), scene("e", 10)],
    2,
  );

  // 90 + 10 against 60 + 50 + 40 would be 100 / 150; dealt longest first it is 130 / 120.
  expect(plan).toEqual({
    dom: [],
    scene: [
      ["a", "d"],
      ["b", "c", "e"],
    ],
  });
});

test("non-scene files stay together in one dom run, longest first, while only scene files shard", () => {
  const plan = deal(
    [scene("s1", 100), scene("s2", 40), dom("x", 10), dom("y", 30), dom("z", 20)],
    2,
  );

  expect(plan).toEqual({
    dom: ["y", "z", "x"],
    scene: [["s1"], ["s2"]],
  });
});

test("more shards than scene files omits empty shards, and zero scene files creates none", () => {
  expect(deal([scene("s", 5)], 3)).toEqual({ dom: [], scene: [["s"]] });
  expect(deal([dom("x", 5), dom("y", 10)], 3)).toEqual({ dom: ["y", "x"], scene: [] });
});

test("the arguments before the first option pick the files whose path holds one of them", () => {
  const files = [
    "src/a/One.svelte.test.ts",
    "src/b/Two.svelte.test.ts",
    "src/b/Three.svelte.test.ts",
  ];

  expect(picked(files, ["src/b", "Three", "-t", "src/a", "--reporter=dot"])).toEqual({
    files: ["src/b/Two.svelte.test.ts", "src/b/Three.svelte.test.ts"],
    options: ["-t", "src/a", "--reporter=dot"],
    record: false,
    cache: false,
  });
});

test("no file filter keeps every file", () => {
  expect(picked(["x", "y"], ["--bail", "1"])).toEqual({
    files: ["x", "y"],
    options: ["--bail", "1"],
    record: false,
    cache: false,
  });
});

test("cached timings override recorded timings while keeping recorded entries for uncached files", () => {
  const recorded = {
    "a.svelte.test.ts": 4000,
    "b.svelte.test.ts": 1200,
  };

  const cached = {
    "b.svelte.test.ts": 1850,
    "c.svelte.test.ts": 900,
  };

  expect(mergeTimes(recorded, cached)).toEqual({
    "a.svelte.test.ts": 4000,
    "b.svelte.test.ts": 1850,
    "c.svelte.test.ts": 900,
  });
});

test("picked separates --record-timings and --cache from vitest options", () => {
  expect(
    picked(["src/a.svelte.test.ts"], ["src/a", "--record-timings", "--cache", "--reporter=dot"]),
  ).toEqual({
    files: ["src/a.svelte.test.ts"],
    options: ["--reporter=dot"],
    record: true,
    cache: true,
  });
  expect(picked(["src/a.svelte.test.ts"], []).cache).toBe(false);
});

test("the scene shard count defaults to two on GPU and up to six on software, else COMPONENT_SHARDS must be a positive integer", () => {
  expect(shardCount(undefined, 18, "gpu")).toBe(2);
  expect(shardCount(undefined, 18, "software")).toBe(6);
  expect(shardCount(undefined, 32, "software")).toBe(6);
  expect(shardCount(undefined, 9, "software")).toBe(3);
  expect(shardCount(undefined, 2, "software")).toBe(1);
  expect(shardCount("4", 18, "gpu")).toBe(4);

  for (const bad of ["0", "", "x", "2.5", "-1"])
    expect(() => shardCount(bad, 18, "software")).toThrow();
});

test("the dom run leaves room for concurrent scene shards, capped at eight and at least two", () => {
  expect(domWorkers(undefined, 18, 4)).toBe(8);
  expect(domWorkers(undefined, 18, 0)).toBe(8);
  expect(domWorkers(undefined, 8, 2)).toBe(4);
  expect(domWorkers(undefined, 4, 2)).toBe(2);
  expect(domWorkers("10", 18, 4)).toBe(10);
});
