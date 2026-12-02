/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the maps' typed arrays. */
// What the builder shows of the irradiance maps (ADR 37, #1001): the service's maps, minus any
// face that changed since they were made, under one scale, and the sample under a ray. Driven
// through the real service on Workers that run on the test's thread, and its fake clock.
import { afterEach, expect, test } from "bun:test";
import type { Answer, Engine, Mesh, Maps } from "@sunreye/scene";
import { Sight } from "../../../../../../packages/builder/src/maps/sight.ts";
import { house, PAUSE, results, RUN, scene, until } from "../results/results.harness.ts";

const ended: (() => void)[] = [];

afterEach(() => {
  for (const end of ended.splice(0)) end();
});

/** The page's service on a house, its maps made once edits have paused. */
async function made(engine: Engine = house()) {
  const { service, clock } = results(engine);

  ended.push(() => {
    service.end();
  });
  service.scene(scene(engine), [], {});
  service.run(RUN);
  clock.pass(PAUSE);
  await until(service, ({ maps }) => maps?.stale === false);

  return { service, clock, engine };
}

const EMPTY: Mesh = { positions: new Float32Array(), indices: new Uint32Array() };

/** What an engine call answers when it changes `ids`' meshes and deletes `deleted`. */
const changing = (ids: readonly number[], deleted: readonly number[] = []): Answer => ({
  created: [],
  deleted,
  changed: { meshes: new Map(ids.map((id) => [id, EMPTY])), derived: new Map() },
  warnings: [],
  lines: [],
});

const ids = (maps: Maps | undefined) => maps?.faces.map(({ id }) => id);

const down = (x: number, z: number) => ({ origin: [x, 20, z], direction: [0, -1, 0] }) as const;

test("with no service there is nothing to show", () => {
  const sight = new Sight();

  expect(sight.state.maps).toBeUndefined();
  expect(sight.state.scale).toEqual({ max: 0 });
  sight.read(down(5, 6));
  expect(sight.state.reading).toBeUndefined();
});

test("the maps the service made show under one scale, from 0 to the best spot of the roofs", async () => {
  const { service } = await made();
  const sight = new Sight(service);

  expect(ids(sight.state.maps)).toEqual([11, 12]);
  expect(sight.state.stale).toBe(false);
  expect(sight.state.scale.max).toBeGreaterThan(0);

  sight.read(down(5, 6));
  expect(sight.state.reading?.id).toBe(11);
  expect(sight.state.reading?.share).toBeGreaterThan(0.5);
  sight.read();
  expect(sight.state.reading).toBeUndefined();
});

test("a face that changed loses its map until the service's new one lands", async () => {
  const { service, clock, engine } = await made();
  const sight = new Sight(service);
  const { scale } = sight.state;
  const told: (readonly number[] | undefined)[] = [];

  sight.listen(({ maps }) => {
    told.push(ids(maps));
  });
  sight.changed(changing([11]));
  expect(ids(sight.state.maps)).toEqual([12]);
  // The colours keep the scene's scale: one face going leaves the others as they were.
  expect(sight.state.scale).toEqual(scale);
  expect(told.at(-1)).toEqual([12]);

  sight.read(down(5, 6));
  expect(sight.state.reading).toBeUndefined();

  // The answer going stale, or the drag going on, brings no map back.
  service.editing();
  await until(service, ({ maps }) => maps?.stale === true);
  expect(ids(sight.state.maps)).toEqual([12]);
  expect(sight.state.stale).toBe(true);

  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);
  await until(service, ({ maps }) => maps?.stale === false);
  expect(ids(sight.state.maps)).toEqual([11, 12]);
  expect(sight.state.stale).toBe(false);
});

test("a face deleted, or one that never had a map, changes nothing but its own", async () => {
  const { service } = await made();
  const sight = new Sight(service);

  sight.changed(changing([99]));
  expect(ids(sight.state.maps)).toEqual([11, 12]);
  sight.changed(changing([], [12]));
  expect(ids(sight.state.maps)).toEqual([11]);
});

test("an edit's stale answer is told as stale, with its maps still drawn", async () => {
  const { service } = await made();
  const sight = new Sight(service);

  service.editing();
  await until(service, ({ maps }) => maps?.stale === true);
  expect(sight.state.stale).toBe(true);
  expect(ids(sight.state.maps)).toEqual([11, 12]);
});

test("a Sight taken off the service hears nothing more", async () => {
  const { service, clock, engine } = await made();
  const sight = new Sight(service);
  let told = 0;

  sight.listen(() => {
    told += 1;
  });
  sight.dispose();
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);
  await until(service, ({ maps }) => maps?.stale === false);
  expect(told).toBe(0);
});
