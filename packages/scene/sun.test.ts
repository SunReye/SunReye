// Where the sun stands through the typed wrapper (#1003): as pv reckons it for the shading table,
// so the studio's shadows are the ones the plant runs under. pv's own cases are the crate's tests.
import { expect, test } from "bun:test";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const BERLIN = { latitude: 52.52, longitude: 13.38 };

/** Seconds since 1970 at a UTC time on 2026-06-21. */
const june = (hours: number, minutes = 0) => Date.UTC(2026, 5, 21, hours, minutes) / 1000;

test("the sun stands due south at a Berlin solar noon, east in the morning, under the horizon at night", () => {
  const engine = openEngine(instance.exports);

  // The sun crosses Berlin's meridian about 11:08 UTC, 61° high.
  const noon = engine.sun({ ...BERLIN, unix: june(11, 8) });
  const morning = engine.sun({ ...BERLIN, unix: june(5) });
  const night = engine.sun({ ...BERLIN, unix: june(23) });

  expect(Math.abs(noon.azimuth)).toBeLessThan(1);
  expect(90 - noon.zenith).toBeCloseTo(60.9, 0);
  // pv's azimuth: 0 south, west positive, so the morning sun's is below −90.
  expect(morning.azimuth).toBeLessThan(-90);
  expect(morning.zenith).toBeLessThan(90);
  expect(night.zenith).toBeGreaterThan(90);
});
