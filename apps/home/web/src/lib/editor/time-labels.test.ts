/// <reference types="bun" />
// The time slider's production on the label layer (ADR 35 *Labels*, #1003): in Ertrag each string
// with a value at the slider's instant has a label at its first module saying its watts, "≈"
// where the host only estimates it. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- views carry the editor and its answers. */
import { expect, test } from "bun:test";
import { labelNumbers } from "../../../../../../packages/builder/src/editor/label-numbers.ts";
import { stored, strungBench, viewed } from "./time.harness.ts";

test("in Select each string's production at the instant hangs as a label at its first module", async () => {
  const { production } = stored();
  const { editor } = strungBench(production);

  editor.act("level.ertrag");
  editor.time({ day: "2026-06-20", minutes: 600 });

  const { labels } = await viewed(editor, (view) => view.time?.strings !== undefined);
  const [label, ...more] = labels.main?.labels ?? [];

  expect(more).toEqual([]);
  expect(label).toMatchObject({
    id: 18,
    says: { kind: "string", power: { watts: 900, estimated: true } },
  });
  expect(labelNumbers(label?.says ?? { kind: "string", name: "" })).toEqual(["≈ 900 W"]);
});

test("in Select a measured kilowatt reads to a tenth, and no string has a label outside Ertrag", async () => {
  const { production } = stored();
  const { editor } = strungBench(production);

  expect(
    labelNumbers({ kind: "string", name: "Süd", power: { watts: 1234, estimated: false } }),
  ).toEqual(["1,2 kW"]);

  editor.act("level.ertrag");
  editor.time({ day: "2026-06-20", minutes: 600 });
  await viewed(editor, (view) => view.time?.strings !== undefined);
  editor.act("level.strings");

  expect(editor.view.labels.main?.labels).toEqual([]);
});
