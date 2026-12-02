/// <reference types="bun" />
// The page's results (ADR 37, #999) at the controller's seam, on fake time: an instant's results
// follow every edit, a year's results and the maps run once edits pause, a new edit cancels the
// run and the last answer stays, marked stale. Real engines run on the test's thread.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- states hold the maps' typed arrays. */
import { expect, test } from "bun:test";
import { spawn } from "../../../../../../packages/builder/src/entries/results.ts";
import { Gate } from "./local.harness.ts";
import {
  NOON,
  PAUSE,
  RUN,
  applied,
  house,
  plain,
  results,
  scene,
  until,
} from "./results.harness.ts";

test("a year with nothing kept over one, two and four Workers is the page's own year", async () => {
  const engine = house();
  const expected = engine.year(RUN);

  for (const workers of [1, 2, 4]) {
    const { service, clock } = results(engine, workers);

    service.scene(scene(engine), [], {});
    service.run(RUN);
    clock.pass(PAUSE);

    // oxlint-disable-next-line no-await-in-loop -- one count of Workers at a time.
    const { year } = await until(service, (state) => state.year !== undefined);

    expect(year).toEqual({ answer: expected, stale: false });
    service.end();
  }
});

test("over the browser's own Workers, the year and the instant are the page's own", async () => {
  const engine = house();
  const { service, clock } = results(engine, 3, new Gate(), undefined, undefined, spawn);

  service.run(RUN);
  service.at(NOON);
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);

  const ran = await until(
    service,
    (state) => state.year !== undefined && state.instant !== undefined,
  );

  expect(ran.year).toEqual({ answer: engine.year(RUN), stale: false });
  expect(ran.instant).toEqual({ answer: engine.results(NOON), stale: false });
  service.end();
});

test("an instant's results follow every step, and a year's wait until edits pause", async () => {
  const engine = house();
  const { service, clock } = results(engine);

  service.run(RUN);
  service.at(NOON);
  service.scene(scene(engine), [], {});

  const first = await until(service, (state) => state.instant !== undefined);

  expect(first.instant).toEqual({ answer: engine.results(NOON), stale: false });

  // Module 16 unwired: its micro-inverter, 20, delivers nothing.
  applied(engine, { op: "delete", ids: [20] });
  clock.pass(PAUSE - 1);
  service.scene(scene(engine), [], {});

  const second = await until(service, (state) => state.instant !== first.instant);

  expect(second.instant).toEqual({ answer: engine.results(NOON), stale: false });
  expect(second.instant).not.toEqual(first.instant);
  expect([second.running, second.year]).toEqual([false, undefined]);

  clock.pass(PAUSE - 1);
  expect(service.state.running).toBe(false);
  clock.pass(1);
  expect(service.state.running).toBe(true);
  service.end();
});

test("a new edit cancels the run; the last answer stays, stale, until the new one lands", async () => {
  const engine = house();
  const gate = new Gate();
  const crossed = { parts: 0 };

  const { service, clock } = results(engine, 2, gate, undefined, (message) => {
    if (message.kind === "part") crossed.parts += 1;
  });

  service.run(RUN);
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);

  const first = await until(
    service,
    (state) => state.year !== undefined && state.maps !== undefined,
  );

  const year = engine.year(RUN);

  expect(first.year).toEqual({ answer: year, stale: false });

  applied(engine, { op: "delete", ids: [20] });
  service.scene(scene(engine), [], {});
  expect(service.state.year).toEqual({ answer: year, stale: true });
  expect(service.state.maps?.stale).toBe(true);

  // The run under way holds after a month; an edit comes, and the run answers nothing.
  const held = gate.hold();

  clock.pass(PAUSE);
  await held;
  applied(engine, { op: "delete", ids: [19] });
  service.scene(scene(engine), [], {});
  crossed.parts = 0;
  gate.open();
  await until(service, (state) => !state.running);
  // Each Worker stops at the gate: none runs a month more of the cancelled run.
  await Promise.resolve();
  expect(crossed.parts).toBe(0);
  expect(service.state.year).toEqual({ answer: year, stale: true });

  clock.pass(PAUSE);

  const last = await until(service, (state) => state.year?.stale === false);

  expect(last.year?.answer).toEqual(engine.year(RUN));
  expect(last.year?.answer).not.toEqual(year);
  service.end();
});

test("the maps run beside the year once edits pause", async () => {
  const engine = house();
  const { service, clock } = results(engine);
  const { latitude, longitude, weather } = RUN;

  service.run(RUN);
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);

  const { maps } = await until(service, (state) => state.maps !== undefined);

  expect(maps?.stale).toBe(false);
  expect(plain(maps?.answer)).toEqual(plain(engine.maps({ latitude, longitude, weather })));
  service.end();
});

test("a drag holds every answer, stale, and nothing runs until its step lands", async () => {
  const engine = house();
  const { service, clock } = results(engine);

  service.run(RUN);
  service.at(NOON);
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);

  const before = await until(
    service,
    (state) => state.year !== undefined && state.maps !== undefined && state.instant !== undefined,
  );

  applied(engine, { op: "delete", ids: [20] });
  service.editing();
  const { instant, year, maps, running } = service.state;

  expect([instant?.stale, year?.stale, maps?.stale, running]).toEqual([true, true, true, false]);
  expect([instant?.answer, year?.answer, maps?.answer]).toEqual([
    before.instant?.answer,
    before.year?.answer,
    before.maps?.answer,
  ]);

  clock.pass(PAUSE);
  expect(service.state.running).toBe(false);

  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);
  expect(service.state.running).toBe(true);

  const after = await until(service, (state) => state.year?.stale === false);

  expect(after.instant).toEqual({ answer: engine.results(NOON), stale: false });
  // Whether a run retraced says what was kept, not what it answers.
  expect({ ...after.year?.answer, traced: true }).toEqual({ ...engine.year(RUN), traced: true });
  service.end();
});

test("a Worker that throws is told, and the page stops waiting on it", async () => {
  const engine = house();
  // A module with nothing in it: no memory, no engine.
  const empty = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  const { service, clock } = results(engine, 2, new Gate(), empty);

  service.run(RUN);
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);

  const failed = await until(service, (state) => !state.running && state.failed !== undefined);

  expect(failed.failed).toContain("memory");
  expect(failed.year).toBeUndefined();
  service.end();
});

test("a year's run saves nothing with the document and sends nothing out", async () => {
  const engine = house();
  const document = scene(engine);
  const fetched: unknown[] = [];
  const { fetch } = globalThis;

  globalThis.fetch = Object.assign(
    (...asked: unknown[]) => {
      fetched.push(asked);

      return Promise.resolve(Response.error());
    },
    { preconnect: fetch.preconnect },
  );

  try {
    const { service, clock } = results(engine);

    service.run(RUN);
    service.at(NOON);
    service.scene(document, [], {});
    clock.pass(PAUSE);
    await until(service, (state) => state.year !== undefined && state.maps !== undefined);
    service.end();
  } finally {
    globalThis.fetch = fetch;
  }

  expect(scene(engine)).toBe(document);
  expect(fetched).toEqual([]);
});

test("a scene the Workers cannot take answers nothing fresh until one they can", async () => {
  const engine = house();
  const { service, clock } = results(engine);

  service.run(RUN);
  service.at(NOON);
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);
  await until(service, (state) => state.year?.stale === false && state.maps?.stale === false);

  service.scene("not a document", [], {});
  clock.pass(PAUSE);

  const refused = await until(service, (state) => !state.running && state.year?.stale === false);

  const loaded = engine.load("not a document");

  if (!("refused" in loaded)) throw new Error("the engine took no document");

  const why = { refused: loaded.refused };

  expect(refused.year?.answer).toEqual(why);
  expect(refused.maps?.answer).toEqual(why);
  expect(refused.instant?.answer).toEqual(why);

  service.scene(scene(engine), [], {});

  const back = await until(service, (state) => state.instant?.answer !== refused.instant?.answer);

  expect(back.instant).toEqual({ answer: engine.results(NOON), stale: false });
  service.end();
});
