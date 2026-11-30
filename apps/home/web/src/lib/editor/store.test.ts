/// <reference types="bun" />
// Home's store for the editor (#922, #931): a Save writes the engine's document through the
// core's layout route (ADR 9), which takes the instant it applies from and the document alone.
import { expect, test } from "bun:test";
import { connect } from "../api/core.ts";
import { json, problem, scripted, type Frozen, type Schema } from "../api/core.harness.ts";
import { homeStore } from "./store.ts";
import { DATASHEET } from "./modules.harness.ts";

const DOCUMENT = '{"version":1,"nextId":1,"scene":{"buildings":[]}}';

const VERSION = { document: DOCUMENT, appliesFrom: "2026-11-26T23:00:00.000Z" };

const SOUTH = {
  id: 5,
  name: "Süd",
  datasheet: DATASHEET,
  device: 1,
  input: 1,
  modules: 16,
  optimized: 0,
  tilt: 35,
  azimuth: 0,
  loss: 2,
};

/** The layout the core answers a Save with: its string and an inverter's type carried on. */
const IN_FORCE: Frozen<Schema<"Layout">> = {
  appliesFrom: "2026-11-01T00:00:00Z",
  strings: [SOUTH],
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

test("a Save writes the instant and the document alone, in one request", async () => {
  const core = scripted(json("Layout", IN_FORCE));

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    appliesFrom: IN_FORCE.appliesFrom,
    warnings: [],
  });
  expect(methods(core.requests)).toEqual(["PUT"]);

  const put: unknown = await core.requests[0]?.json();

  expect(put).toEqual({ appliesFrom: VERSION.appliesFrom, document: DOCUMENT });
});

test("a kept Save answers the layout's warnings, each worded with its string's name", async () => {
  const warned = {
    ...IN_FORCE,
    warnings: [{ string: 5, openCircuitVoltage: 640.4, maxInputVoltage: 600 }],
  };

  const core = scripted(json("Layout", warned));

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    appliesFrom: IN_FORCE.appliesFrom,
    warnings: ["Süd: 640 V Leerlaufspannung bei −10 °C übersteigen die 600 V des Wechselrichters."],
  });
});

test("a Save the core refuses is not kept, with the core's code", async () => {
  const core = scripted(problem(422, "layout.document"));

  expect(await homeStore(connect(core)).save(VERSION)).toEqual({
    problem: "layout.document",
  });
});

test("a Save the core refuses for its modules' place names the modules", async () => {
  const refused = Response.json(
    { status: 422, code: "layout.module-place", pointer: "/document", ids: [15, 16] },
    { status: 422, headers: { "content-type": "application/problem+json" } },
  );

  expect(await homeStore(connect(scripted(refused))).save(VERSION)).toEqual({
    problem: "layout.module-place",
    modules: [15, 16],
  });
});
