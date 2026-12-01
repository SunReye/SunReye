// An equipment object through the typed wrapper (ADR 34, #982): stood on the ground, dragged as a
// drag of previews, committed and saved, and read back where it was left. The engine's own cases
// are the crate's tests.

/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine's handle, read in place. */
import { expect, test } from "bun:test";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

/** Where wallbox `id` stands, as the engine reads it. */
function middleOf(engine: ReturnType<typeof openEngine>, id: number) {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "groundEquipment" ? value.middle : undefined;
}

test("a wallbox stood on the ground, dragged and saved, loads back where it was left", () => {
  const engine = openEngine(instance.exports);

  const added = engine.apply({
    op: "add",
    object: { kind: "equipment", equipment: "wallbox", device: 9 },
    place: { ground: [10, 0] },
  });

  if ("refused" in added) throw new Error(added.refused.code);

  const [wallbox = 0] = added.created;

  expect(engine.elements()).toEqual([
    { id: wallbox, kind: "wallbox", building: wallbox, device: 9 },
  ]);

  engine.begin({ op: "move", ids: [wallbox], offset: [0, 0] });

  for (const step of [1, 2, 3])
    engine.preview({ op: "move", ids: [wallbox], offset: [step, step] });

  expect("refused" in engine.commit()).toBe(false);
  expect(middleOf(engine, wallbox)).toEqual([13, 3]);

  const saved = engine.save();

  if (saved instanceof Object) throw new TypeError(saved.refused.code);

  const loaded = openEngine(instance.exports);

  loaded.load(saved);

  expect(middleOf(loaded, wallbox)).toEqual([13, 3]);
  expect(loaded.save()).toBe(saved);
});
