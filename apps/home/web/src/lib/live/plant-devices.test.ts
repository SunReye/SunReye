// The plant's devices as the dashboard's scene waits for them (#982): read by id, or none, so
// that every device counts as known, where the core refuses, fails or does not answer in time.
// The wait is handed in: nothing here reads a clock.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's answers, handed back as they are. */
import { expect, test } from "bun:test";
import type { Core } from "../api/core.ts";
import { plantDevices } from "./plant-devices.ts";

type Devices = Awaited<ReturnType<Core["devices"]>>;

const answering = (devices: Readonly<Devices>): Pick<Core, "devices"> => ({
  devices: () => Promise.resolve(devices),
});

/** A wait that never ends, and one that ends at once. */
const never = () => Promise.withResolvers<void>().promise;
const atOnce = () => Promise.resolve();

test("the plant's devices are read by id", async () => {
  const core = answering([
    { id: 1, name: "Deye", profile: "deye", connection: 1, unit: 1 },
    { id: 4, name: "EVCC", profile: "evcc", connection: 2, unit: 1 },
  ]);

  expect(await plantDevices(core, never)).toEqual(new Set([1, 4]));
});

test("a refusal, a failure or no answer in time reads as none", async () => {
  const silent: Pick<Core, "devices"> = { devices: () => Promise.withResolvers<never>().promise };

  const failing: Pick<Core, "devices"> = {
    devices: () => Promise.reject(new TypeError("offline")),
  };

  expect(await plantDevices(silent, atOnce)).toBeUndefined();
  expect(await plantDevices(failing, never)).toBeUndefined();
  expect(await plantDevices(answering({ problem: "auth.required" }), never)).toBeUndefined();
});
