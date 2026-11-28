// Snapping alone (ADR 31 *Snapping*, #908 Testing Decisions): a place, the engine's candidates
// and the chain's last point in; the snapped place and the snap that caught out.
import { describe, expect, test } from "bun:test";
import { snapped, turnSnapped } from "../../../../../../packages/builder/src/editor/snap.ts";

const NONE = { points: [], edges: [] } as const;

/** The plan direction `degrees` anticlockwise from east, 1 long. */
const turn = (degrees: number) =>
  [Math.cos((degrees * Math.PI) / 180), -Math.sin((degrees * Math.PI) / 180)] as const;

/** An edge from (0, 0) east to (10, 0). */
const EAST = {
  id: 7,
  ends: [
    [0, 0],
    [10, 0],
  ],
} as const;

describe("snapping a place", () => {
  test("a point in reach gives its exact stored place and id", () => {
    const point = { id: 3, x: 1.234_567_891, z: -2.345_678_912 };

    expect(
      snapped({ place: [1.3, -2.3], nearby: { points: [point], edges: [] }, radius: 0.5 }),
    ).toEqual({ place: [1.234_567_891, -2.345_678_912], name: "point", point: 3 });
  });

  test("an edge's middle in reach beats the edge", () => {
    expect(
      snapped({ place: [5.2, 0.1], nearby: { points: [], edges: [EAST] }, radius: 0.5 }),
    ).toEqual({ place: [5, 0], name: "midpoint", edge: 7 });
  });

  test("an edge in reach takes the place on it nearest the pointer", () => {
    expect(
      snapped({ place: [2, 0.3], nearby: { points: [], edges: [EAST] }, radius: 0.5 }),
    ).toEqual({ place: [2, 0], name: "edge", edge: 7 });
  });

  test("the eave is a line of its own, named so", () => {
    const eave = [
      [0, 4],
      [10, 4],
    ] as const;

    expect(snapped({ place: [2, 4.2], nearby: NONE, eave, radius: 0.5 })).toEqual({
      place: [2, 4],
      name: "eave",
    });
  });

  test("nothing in reach and no last point leaves the place", () => {
    expect(snapped({ place: [2, 3], nearby: NONE, radius: 0.5 })).toEqual({ place: [2, 3] });
  });

  test("off, nothing snaps", () => {
    const point = { id: 3, x: 2, z: 3 };

    expect(
      snapped({ place: [2.1, 3], nearby: { points: [point], edges: [] }, radius: 0.5, off: true }),
    ).toEqual({ place: [2.1, 3] });
  });
});

describe("snapping a line's direction from the last point", () => {
  test("within 3° of a ground axis it lies on it", () => {
    // 2° off east.
    const place = [
      10 * Math.cos((2 * Math.PI) / 180),
      -10 * Math.sin((2 * Math.PI) / 180),
    ] as const;

    const { place: at, name } = snapped({ place, from: [0, 0], nearby: NONE, radius: 0.1 });

    expect(name).toBe("angle");
    expect(at[1]).toBe(0);
    expect(at[0]).toBeCloseTo(10 * Math.cos((2 * Math.PI) / 180), 12);
  });

  test("45° is a ground angle too", () => {
    const { place, name } = snapped({ place: [5, -5.3], from: [0, 0], nearby: NONE, radius: 0.1 });

    expect(name).toBe("angle");
    expect(place[0]).toBeCloseTo(-place[1], 12);
  });

  test("more than 3° off every angle is free", () => {
    // 10° off east.
    expect(snapped({ place: [10, -1.763], from: [0, 0], nearby: NONE, radius: 0.1 })).toEqual({
      place: [10, -1.763],
    });
  });
});

describe("snapping a line's direction to the eave", () => {
  test("the eave's direction, named so", () => {
    // An eave at 30° from east; the pointer 1° off it.
    const [ex, ez] = turn(30);

    const eave = [
      [20, 20],
      [20 + 10 * ex, 20 + 10 * ez],
    ] as const;

    const [px, pz] = turn(31);

    const { place, name } = snapped({
      place: [5 * px, 5 * pz],
      from: [0, 0],
      nearby: NONE,
      eave,
      radius: 0.1,
    });

    expect(name).toBe("eave");
    expect(place[0] * ez - place[1] * ex).toBeCloseTo(0, 12);
  });
});

describe("snapping a line's direction to what is in reach", () => {
  test("parallel and perpendicular to an edge in reach", () => {
    // An edge at 20° from east, so neither is a ground angle.
    const [ex, ez] = [Math.cos((20 * Math.PI) / 180), -Math.sin((20 * Math.PI) / 180)];

    const edge = {
      id: 9,
      ends: [
        [5, 5],
        [5 + 4 * ex, 5 + 4 * ez],
      ],
    } as const;

    const nearby = { points: [], edges: [edge] };

    const parallel = snapped({
      place: [3 * ex + 0.05, 3 * ez],
      from: [0, 0],
      nearby,
      radius: 0.01,
    });

    const square = snapped({ place: [-3 * ez, 3 * ex + 0.05], from: [0, 0], nearby, radius: 0.01 });

    expect(parallel.name).toBe("parallel");
    expect(parallel.place[0] * ez - parallel.place[1] * ex).toBeCloseTo(0, 12);
    expect(square.name).toBe("perpendicular");
    expect(square.place[0] * ex + square.place[1] * ez).toBeCloseTo(0, 12);
  });

  test("a point beats an angle", () => {
    const point = { id: 4, x: 10, z: 0.2 };

    expect(
      snapped({
        place: [10, 0.1],
        from: [0, 0],
        nearby: { points: [point], edges: [] },
        radius: 0.5,
      }),
    ).toEqual({ place: [10, 0.2], name: "point", point: 4 });
  });
});

describe("snapping a turn", () => {
  test("within 3° of a multiple of 45° it is that multiple", () => {
    expect(turnSnapped(88, undefined, false)).toEqual({ angle: 90, name: "angle" });
    expect(turnSnapped(-46.5, undefined, false)).toEqual({ angle: -45, name: "angle" });
    expect(turnSnapped(1.5, undefined, false)).toEqual({ angle: 0, name: "angle" });
  });

  test("between, it is free", () => {
    expect(turnSnapped(20, undefined, false)).toEqual({ angle: 20 });
  });

  test("a turn that lays the eave on a ground axis, named the eave", () => {
    // An eave heading 100°: a turn of -10° lays it east.
    expect(turnSnapped(-11.5, 100, false)).toEqual({ angle: -10, name: "eave" });
  });

  test("off, nothing snaps", () => {
    expect(turnSnapped(88, undefined, true)).toEqual({ angle: 88 });
  });
});
