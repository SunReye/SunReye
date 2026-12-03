/// <reference types="bun" />
import { expect, test } from "bun:test";
import { connect } from "../api/core.ts";
import { problem, scripted } from "../api/core.harness.ts";
import {
  bakeReader,
  bodyBakeReader,
  bodyReader,
  connectedLoadpoints,
  dashboard,
  keptChoice,
  sceneLayout,
} from "./dashboard.ts";

const able = { scene: true, webgl2: true, lowPower: false, choice: null } as const;

test("with a scene and WebGL2 the dashboard opens on the 3D scene, and may switch to 2D", () => {
  expect(dashboard(able)).toEqual({ shows: "3d", toggles: true });
  expect(dashboard({ ...able, choice: "2d" })).toEqual({ shows: "2d", toggles: true });
});

test("without a scene, without WebGL2 or with the low-power switch on, the 2D flow shows", () => {
  for (const lacking of [{ scene: false }, { webgl2: false }, { lowPower: true }]) {
    expect(dashboard({ ...able, choice: "3d", ...lacking })).toEqual({
      shows: "2d",
      toggles: false,
    });
  }
});

test("a toggle kept as anything else is no choice", () => {
  expect([keptChoice("2d"), keptChoice("3d"), keptChoice("flat"), keptChoice(null)]).toEqual([
    "2d",
    "3d",
    null,
    null,
  ]);
});

/** A core that answers every request with `answer`, or fails when there is none. */
function serving(answer?: string) {
  return connect({
    base: "http://core.test/",
    fetch: () =>
      answer === undefined
        ? Promise.reject(new TypeError("offline"))
        : Promise.resolve(
            new Response(answer, { headers: { "content-type": "application/json" } }),
          ),
  });
}

test("only a layout with a scene opens the 3D scene; none, a refusal or no core opens none", async () => {
  const document = '{"version":1,"nextId":1,"scene":{"buildings":[]}}';
  const layout = { appliesFrom: "2026-11-01T00:00:00Z", strings: [], warnings: [] };

  expect(await sceneLayout(serving(JSON.stringify({ ...layout, document })))).toEqual({
    ...layout,
    document,
  });
  expect(await sceneLayout(serving(JSON.stringify(layout)))).toBeNull();
  expect(await sceneLayout(serving())).toBeNull();
});

test("the cars parked are the loadpoints reporting a connected vehicle; none before the stream answers", () => {
  const devices = {
    "0": { "grid.power": 300 },
    "4": { "ev.connected": 1, "ev.charge.power": 7200 },
    "5": { "ev.connected": 0 },
    "6": { "ev.connected": 1 },
  };

  expect(connectedLoadpoints({ devices })).toEqual([4, 6]);
  expect(connectedLoadpoints({ problem: "auth.required" })).toEqual([]);
  expect(connectedLoadpoints()).toEqual([]);
});

test("an uploaded car body is read as its bytes, and as none where the core refuses it", async () => {
  const read = bodyReader(
    connect(scripted(new Response(new Uint8Array([1, 2, 3])), problem(404, "car.none"))),
  );

  const stored = await read("ab".repeat(32));

  expect(stored && new Uint8Array(stored)).toEqual(new Uint8Array([1, 2, 3]));
  expect(await read("cd".repeat(32))).toBeUndefined();
});

test("the bake reader hands the core's bytes for a key, and none where the core has no bake", async () => {
  const read = bakeReader(
    connect(scripted(new Response(new Uint8Array([4, 5])), problem(404, "bake.none"))),
  );

  const stored = await read("ab".repeat(32));

  expect(stored && new Uint8Array(stored)).toEqual(new Uint8Array([4, 5]));
  expect(await read("cd".repeat(32))).toBeUndefined();
});

test("a car body's bake reader hands the core's bytes for an id, and none where it has none", async () => {
  const read = bodyBakeReader(
    connect(scripted(new Response(new Uint8Array([6])), problem(404, "bake.none"))),
  );

  const stored = await read("ab".repeat(32));

  expect(stored && new Uint8Array(stored)).toEqual(new Uint8Array([6]));
  expect(await read("cd".repeat(32))).toBeUndefined();
});
