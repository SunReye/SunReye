/// <reference types="bun" />
// Home's store for the editor (#922): a Save writes the engine's document through the core's
// layout route (ADR 9), which sets every member, so the strings, the old scene and the types in
// force go back as they were read.
import { expect, test } from "bun:test";
import { connect } from "../api/core.ts";
import { json, problem, scripted, type Frozen, type Schema } from "../api/core.harness.ts";
import { homeStore } from "./store.ts";

const DOCUMENT = '{"version":1,"nextId":1,"scene":{"buildings":[]}}';

const VERSION = { document: DOCUMENT, appliesFrom: "2026-11-26T23:00:00.000Z" };

const SOUTH = {
  id: 5,
  name: "Süd",
  moduleType: 7,
  device: 1,
  input: 1,
  modules: 16,
  optimized: 0,
  tilt: 35,
  azimuth: 0,
  loss: 2,
};

/** The layout in force: a string, the old builder's scene and an inverter's type. */
const IN_FORCE: Frozen<Schema<"Layout">> = {
  appliesFrom: "2026-11-01T00:00:00Z",
  strings: [SOUTH],
  scene: { north: 0, blocks: [], obstacles: [] },
  inverterTypes: {
    "1": {
      maker: "Maker",
      model: "X6",
      makerCountry: "DE",
      maxInputVoltage: 600,
      acRating: 6000,
      efficiency: 97.5,
      inputs: [],
    },
  },
  document: '{"version":1,"nextId":12,"scene":{"buildings":[]}}',
  warnings: [],
};

/** The methods of the requests made. */
const methods = (requests: readonly Request[]): string[] =>
  requests.map((request) => request.method);

test("a Save writes the document with the strings, scene and types in force", async () => {
  const core = scripted(json("Layout", IN_FORCE), json("Layout", IN_FORCE));

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    appliesFrom: IN_FORCE.appliesFrom,
    warnings: [],
  });
  expect(methods(core.requests)).toEqual(["GET", "PUT"]);

  const put: unknown = await core.requests[1]?.json();

  expect(put).toEqual({
    appliesFrom: VERSION.appliesFrom,
    strings: [SOUTH],
    scene: IN_FORCE.scene,
    inverterTypes: IN_FORCE.inverterTypes,
    batteryTypes: {},
    document: DOCUMENT,
  });
});

test("without a layout yet, a Save writes the document alone", async () => {
  const core = scripted(
    problem(404, "layout.none"),
    json("Layout", { appliesFrom: "2026-11-26T23:00:00Z", strings: [], warnings: [] }),
  );

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    appliesFrom: "2026-11-26T23:00:00Z",
    warnings: [],
  });

  const put: unknown = await core.requests[1]?.json();

  expect(put).toEqual({ appliesFrom: VERSION.appliesFrom, strings: [], document: DOCUMENT });
});

test("a kept Save answers the layout's warnings, each worded with its string's name", async () => {
  const warned = {
    ...IN_FORCE,
    warnings: [{ string: 5, openCircuitVoltage: 640.4, maxInputVoltage: 600 }],
  };

  const core = scripted(json("Layout", IN_FORCE), json("Layout", warned));

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    appliesFrom: IN_FORCE.appliesFrom,
    warnings: ["Süd: 640 V Leerlaufspannung bei −10 °C übersteigen die 600 V des Wechselrichters."],
  });
});

test("a Save the core refuses is not kept, with the core's code", async () => {
  const core = scripted(problem(404, "layout.none"), problem(422, "layout.document"));

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    problem: "layout.document",
  });
});

test("a layout that cannot be read is not written over", async () => {
  const core = scripted(problem(500, "internal"));

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    problem: "internal",
  });
  expect(methods(core.requests)).toEqual(["GET"]);
});
