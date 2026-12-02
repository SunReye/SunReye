// fallow-ignore-file coverage-gaps -- the browser benchmark's page; run by hand with `bun run bench:workers`.
// The profile's plant with #991's cap beside it (ADR 35 *Racks*): a rack field of 32 by 16
// modules on a Flachdach east of the house, each row a string of its own on an input of its own
// of an inverter without a type, as the shading table's trace benchmark wires it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine is driven. */
import type { Answer, Engine, Operation, Refused } from "../../../../../packages/scene/index.js";

const [COLUMNS, ROWS] = [32, 16];
const DEVICE = 99;

const made = (answer: Answer | Refused): readonly number[] => {
  if ("refused" in answer) throw new Error(answer.refused.code);

  return answer.created;
};

/** `engine` with the cap added and wired; it answers the document. */
export function withCap(engine: Engine): string {
  const [building = 0] = made(
    engine.apply({
      op: "placeRoof",
      roof: "flachdach",
      corner: [60, 0],
      width: 100,
      depth: 100,
      eaveHeight: 3,
      top: 7,
    }),
  );

  const field: Operation = {
    op: "add",
    object: {
      kind: "rackField",
      width: COLUMNS * 1.154 - 0.02 + 0.001,
      length: (ROWS - 1) * 2.61 + 1.697_132 + 0.001,
    },
    place: { part: building + 1, face: building + 10, centre: [110, 50] },
  };

  const [, ...modules] = made(engine.apply(field));

  for (let row = 0; row < ROWS; row += 1) {
    const [string = 0] = made(engine.apply({ op: "addString", name: `Reihe ${String(row + 1)}` }));

    made(
      engine.apply({
        op: "wire",
        ids: modules.slice(row * COLUMNS, (row + 1) * COLUMNS),
        into: string,
      }),
    );
    made(engine.apply({ op: "set", ids: [string], property: "device", value: DEVICE }));
    made(engine.apply({ op: "set", ids: [string], property: "input", value: row + 1 }));
  }

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}
