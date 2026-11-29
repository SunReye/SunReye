// `set` through the typed wrapper (ADR 31): a part's colour reaches its meshes as a tint, and a
// building's name its element.

/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Engine, Id } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

/** A flat-roofed rectangle in its engine, by its building's and part's ids. */
interface Drawn {
  readonly engine: Engine;
  readonly building: Id;
  readonly part: Id;
}

/** An engine with a flat-roofed rectangle drawn. */
function drawn(): Drawn {
  const engine = openEngine(instance.exports);

  const answer = engine.apply({
    op: "drawRectangle",
    corners: [
      [4, -3],
      [0, 0],
    ],
    eaveHeight: 2.5,
  });

  if ("refused" in answer) throw new Error(answer.refused.code);

  const kinds = engine.elements();
  const building = kinds.find(({ kind }) => kind === "building")?.id ?? 0;
  const part = kinds.find(({ kind }) => kind === "part")?.id ?? 0;

  return { engine, building, part };
}

test("a part's roof colour tints its roof face's mesh, and clearing it takes the tint off", () => {
  const { engine, part } = drawn();
  const tinted = engine.apply({ op: "set", ids: [part], property: "roofColour", value: "#a5452c" });

  if ("refused" in tinted) throw new Error(tinted.refused.code);

  expect([...tinted.changed.meshes.values()].map((mesh) => mesh.tint)).toEqual(["#a5452c"]);
  expect(tinted.changed.derived.get(part)).toMatchObject({ roofColour: "#a5452c" });

  const cleared = engine.apply({ op: "set", ids: [part], property: "roofColour" });

  if ("refused" in cleared) throw new Error(cleared.refused.code);

  expect([...cleared.changed.meshes.values()].map((mesh) => mesh.tint)).toEqual([undefined]);
});

test("a building's name is listed with its element, and a blank one is refused", () => {
  const { engine, building } = drawn();

  engine.apply({ op: "set", ids: [building], property: "name", value: "Garage" });

  expect(engine.elements().find(({ id }) => id === building)?.name).toBe("Garage");
  expect(engine.apply({ op: "set", ids: [building], property: "name", value: " " })).toEqual({
    refused: { code: "invalid_name", ids: [building] },
  });
});
