/// <reference types="bun" />
// Home's garage for the editor (#951, ADR 35 *Car places*): the plant's EVCC loadpoints, the
// devices of the EVCC profile, and the core's car-body upload, a refusal in the app's words.
import { expect, test } from "bun:test";
import { connect } from "../api/core.ts";
import { BASE, json, problem, scripted } from "../api/core.harness.ts";
import { problemText } from "../i18n/problems.ts";
import { homeGarage } from "./garage.ts";

const DEVICES = {
  devices: [
    { id: 1, connection: 1, name: "Wechselrichter", profile: "deye-sg05lp3", unit: 1 },
    { id: 4, connection: 2, name: "Wallbox Garage", profile: "evcc", unit: 1 },
  ],
};

test("the loadpoints are the plant's devices of the EVCC profile", async () => {
  const garage = await homeGarage(connect(scripted(json("DeviceList", DEVICES))));

  expect(garage.loadpoints).toEqual([{ id: 4, name: "Wallbox Garage" }]);
});

test("a body is uploaded through the core and answers its id, or why it was refused", async () => {
  const id = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

  const core = scripted(
    json("DeviceList", DEVICES),
    json("Uploaded", { id }, { status: 201 }),
    problem(413, "car.size"),
  );

  const garage = await homeGarage(connect(core));
  const glb = new Blob([new Uint8Array([1, 2, 3])]);

  expect(await garage.upload(glb)).toEqual({ body: id });
  expect(await garage.upload(glb)).toEqual({ why: problemText("car.size") });
});

test("without the devices, as for a viewer, no loadpoint is offered", async () => {
  const garage = await homeGarage(connect(scripted(problem(403, "auth.admin"))));

  expect(garage.loadpoints).toEqual([]);
});

test("devices that cannot be read offer no loadpoint, and a body still uploads", async () => {
  const id = "ab".repeat(32);

  const garage = await homeGarage(
    connect({
      base: BASE,
      fetch: (request) =>
        new URL(request.url).pathname.endsWith("/devices")
          ? Promise.reject(new TypeError("offline"))
          : Promise.resolve(json("Uploaded", { id }, { status: 201 })),
    }),
  );

  expect(garage.loadpoints).toEqual([]);
  expect(await garage.upload(new Blob([new Uint8Array([1])]))).toEqual({ body: id });
});

test("a body's bake is held where the core answers one for its id, and put beside the body (ADR 35 Cars)", async () => {
  const id = "ab".repeat(32);

  const core = scripted(
    json("DeviceList", DEVICES),
    new Response(new Uint8Array([0x89, 0x50])),
    problem(404, "bake.none"),
    new Response(null, { status: 201 }),
    problem(404, "car.none"),
  );

  const { bakes } = await homeGarage(connect(core));

  const png = new Uint8Array([0x89, 0x50]);

  expect(await bakes?.has(id)).toBe(true);
  expect(await bakes?.has(id)).toBe(false);

  await bakes?.put(id, png);

  expect(await bakes?.put(id, png).then(() => "", String)).toContain("car.none");
  expect(core.requests.slice(1).map(({ method, url }) => `${method} ${url}`)).toEqual(
    ["GET", "GET", "PUT", "PUT"].map(
      (verb) => `${verb} ${BASE}api/v1/car-bodies/${id}/occlusion-bake`,
    ),
  );
});
