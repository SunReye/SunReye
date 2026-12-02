/// <reference types="bun" />
// One shading table for all results Workers (ADR 37, #1009), at the service's seam: the table is
// traced once per edit, in shares over the Workers where there is much to trace and by the
// instant's Worker alone where there is little, and handed to every Worker, so no Worker's year
// traces it and every answer is the page's own engine's at any count of Workers.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- engines and states' typed arrays. */
import { expect, test } from "bun:test";
import type { Engine, Neighbour } from "../../../../../../packages/scene/index.d.ts";
import { Layers } from "../../../../../../packages/builder/src/entries/results.ts";
import type { FromWorker } from "../../../../../../packages/builder/src/results/protocol.ts";
import { Gate } from "./local.harness.ts";
import {
  NOON,
  PAUSE,
  RUN,
  applied,
  house,
  memoryStore,
  opened,
  plain,
  scene,
  until,
} from "./results.harness.ts";

/** A slab over the house at `height`, which shades it. */
const over = (height: number): readonly Neighbour[] => [
  {
    id: "DEHE0001",
    faces: [
      [
        [0, 0, height],
        [10, 0, height],
        [10, 9, height],
        [0, 9, height],
      ],
    ],
    shown: "hidden",
  },
];

const [LOW, HIGH] = [over(11), over(14)];

/** The house under `slab`. */
function under(slab: readonly Neighbour[]): Engine {
  const engine = house();

  engine.surround(slab);

  return engine;
}

/** How many cells an engine alone traces for `engine`'s scene: one that holds nothing, or the
 * table of the house under `held`. */
function cellsAlone(slab: readonly Neighbour[], held?: readonly Neighbour[]): number {
  const engine = under(held ?? slab);

  if (held !== undefined) {
    engine.results(NOON);
    engine.surround(slab);
  }

  const part = engine.tracePart(0, 1);

  if (part === undefined || "refused" in part) throw new Error("no table traced");

  return part.cells;
}

/** Every message the Workers post, as `tap` hears them. */
function heard() {
  const told: FromWorker[] = [];

  return {
    told,
    tap: (message: FromWorker) => {
      told.push(message);
    },
  };
}

/** What the Workers told of the table and of the year since `told` was last emptied: how many
 * shares were traced, the cells they traced together, and the year's parts that traced. */
function traced(told: FromWorker[]) {
  const shares = told.flatMap((message) =>
    message.kind === "traced" && message.part !== undefined && "table" in message.part
      ? [message.part]
      : [],
  );

  const parts = told.flatMap((message) => (message.kind === "part" ? [message.part.text] : []));

  told.length = 0;

  return {
    shares: shares.length,
    cells: shares.reduce((sum, { cells }) => sum + cells, 0),
    yearsThatTraced: parts.filter((text) => !text.includes('"traced":false')).length,
  };
}

for (const workers of [1, 2, 4, 12]) {
  test(`over ${String(workers)} Workers the table is traced once per edit, and every answer is the page's own`, async () => {
    const engine = under(LOW);
    const { told, tap } = heard();
    // No cell alone: every trace is shared out over the Workers.
    const { service, clock } = opened(engine, { workers, tap, alone: 0 });
    const { latitude, longitude, weather } = RUN;

    const landed = () => {
      clock.pass(PAUSE);

      return until(
        service,
        (state) =>
          state.year?.stale === false &&
          state.maps?.stale === false &&
          state.instant?.stale === false,
      );
    };

    service.run(RUN);
    service.at(NOON);
    service.scene(scene(engine), LOW, {});

    const first = await landed();

    expect(first.year?.answer).toEqual(engine.year(RUN));
    expect(first.instant?.answer).toEqual(engine.results(NOON));
    expect(plain(first.maps?.answer)).toEqual(plain(engine.maps({ latitude, longitude, weather })));
    expect(cellsAlone(LOW)).toBeGreaterThan(0);
    expect(traced(told)).toEqual({ shares: workers, cells: cellsAlone(LOW), yearsThatTraced: 0 });

    // The slab raised: only what it may shade is traced again, once.
    engine.surround(HIGH);
    service.scene(scene(engine), HIGH, {});

    const second = await landed();

    expect(second.year?.answer).toEqual(engine.year(RUN));
    expect(second.year?.answer).not.toEqual(first.year?.answer);
    expect(second.instant?.answer).toEqual(engine.results(NOON));
    expect(traced(told)).toEqual({
      shares: workers,
      cells: cellsAlone(HIGH, LOW),
      yearsThatTraced: 0,
    });
    service.end();
  });
}

test("an edit with little to trace is traced by the instant's Worker alone, whose answer waits for no month", async () => {
  const engine = under(LOW);
  const gate = new Gate();
  const { told, tap } = heard();
  const { service, clock } = opened(engine, { workers: 2, gate, tap });

  service.run(RUN);
  service.at(NOON);
  service.scene(scene(engine), LOW, {});

  const first = await until(service, (state) => state.instant !== undefined);

  expect(traced(told)).toMatchObject({ shares: 1, cells: cellsAlone(LOW) });

  // The year's Workers hold between months while the slab is raised.
  const held = gate.hold();

  clock.pass(PAUSE);
  await held;
  engine.surround(HIGH);
  service.scene(scene(engine), HIGH, {});

  const { instant } = await until(service, (state) => state.instant !== first.instant);

  expect(instant?.answer).toEqual(engine.results(NOON));
  expect(instant).not.toEqual(first.instant);
  expect(traced(told)).toMatchObject({ shares: 1, cells: cellsAlone(HIGH, LOW) });

  gate.open();
  clock.pass(PAUSE);

  const { year } = await until(service, (state) => state.year?.stale === false);

  // The page's engine traced for its instants: whether a run retraced says what was kept.
  expect({ ...year?.answer, traced: true }).toEqual({ ...engine.year(RUN), traced: true });
  expect(traced(told).yearsThatTraced).toBe(0);
  service.end();
});

test("a table the session before kept is handed on, and no Worker traces a cell", async () => {
  const engine = under(LOW);
  const layers = new Layers(memoryStore(), "build");

  const session = async () => {
    const { told, tap } = heard();
    const { service, clock } = opened(engine, { workers: 2, tap, layers, alone: 0 });

    service.run(RUN);
    service.at(NOON);
    service.scene(scene(engine), LOW, {});
    clock.pass(PAUSE);

    const { year } = await until(service, (state) => state.year !== undefined);

    await service.kept;
    service.end();

    return { answer: year?.answer, ...traced(told) };
  };

  const first = await session();
  const again = await session();

  expect(first).toMatchObject({ shares: 2, cells: cellsAlone(LOW), yearsThatTraced: 0 });
  expect(first.answer).toMatchObject({ traced: true });
  expect(again).toMatchObject({ shares: 1, cells: 0, yearsThatTraced: 0 });
  expect(again.answer).toMatchObject({ traced: false });
  expect({ ...again.answer, traced: true }).toEqual({ ...first.answer, traced: true });
});

test("a module moved is traced again alone, and the year after it traces nothing", async () => {
  const engine = under(LOW);
  const { told, tap } = heard();
  const { service, clock } = opened(engine, { workers: 4, tap });

  service.run(RUN);
  service.scene(scene(engine), LOW, {});
  clock.pass(PAUSE);
  await until(service, (state) => state.year?.stale === false);
  engine.year(RUN);
  traced(told);

  applied(engine, { op: "move", ids: [15], offset: [-1, 0] });
  service.scene(scene(engine), LOW, {});
  clock.pass(PAUSE);

  const { year } = await until(service, (state) => state.year?.stale === false);

  expect(year?.answer).toEqual(engine.year(RUN));

  const after = traced(told);

  expect(after).toMatchObject({ shares: 1, yearsThatTraced: 0 });
  expect(after.cells).toBeGreaterThan(0);
  expect(after.cells).toBeLessThan(cellsAlone(LOW));
});
