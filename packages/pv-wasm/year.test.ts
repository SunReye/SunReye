// A year's run through the engine handle, raw (ADR 37, #994): the smoke test's WASM half. The
// fixture holds what the native build answers for the house its steps build
// (`crates/pv-wasm/src/engine.rs` holds the native build to it: to the bit unoptimised, to the
// same tolerance optimised), so the two builds agree: to a relative 1e-8, as wasm32's `sin`, `exp`
// and `powf` are not glibc's to the last bit (4.9e-9 at most when written), or a microwatt-hour: a
// module's small loss is the difference of two large energies, so its last bits move with theirs
// (#996).

import { expect, test } from "bun:test";
import fixture from "./fixtures/year.json";
import { kind, send, wasm } from "./harness.ts";

/** How far a number of the WASM build's answer may stand from the native build's, of it, or in
 * Wh. */
const LIBM = 1e-8;
const FLOOR = 1e-6;

/** A number as JSON writes it. */
const NUMBER = /-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/giu;

/** The numbers of a JSON text, in order. */
const numbers = (text: string): readonly number[] => text.match(NUMBER)?.map(Number) ?? [];

/** `found` against `expected`, both JSON texts: the same text but for its numbers, each number
 * within `LIBM` of the expected one or `FLOOR` of it. */
function near(found: string, expected: string): void {
  expect(found.replaceAll(NUMBER, "#")).toBe(expected.replaceAll(NUMBER, "#"));

  const wanted = numbers(expected);

  const off = numbers(found).filter(
    (number, at) => Math.abs(number - (wanted[at] ?? 0)) > LIBM * Math.abs(wanted[at] ?? 0) + FLOOR,
  );

  expect(off).toEqual([]);
}

test("a year's run through the WASM handle answers as the native build does", () => {
  const engine = wasm.engine_open();

  for (const step of fixture.steps) {
    expect(kind(send(wasm.engine_apply, engine, JSON.stringify(step)))).toEqual(["ok"]);
  }

  const { header } = send(wasm.engine_year, engine, JSON.stringify(fixture.run));

  near(JSON.stringify(header), JSON.stringify({ ok: fixture.results }));
});

test("a year's run given a cable for what the scene lacks is refused naming it", () => {
  const engine = wasm.engine_open();

  for (const step of fixture.steps) send(wasm.engine_apply, engine, JSON.stringify(step));

  const run = { ...fixture.run, cables: { dc: { "15": { length: 10, crossSection: 4 } } } };

  expect(send(wasm.engine_year, engine, JSON.stringify(run)).header).toEqual({
    refused: { code: "unknown_id", ids: [15] },
  });
});
