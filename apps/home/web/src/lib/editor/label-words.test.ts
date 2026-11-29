/// <reference types="bun" />
// A label names its object as the inspector does (#953, #908 *Labels*): every kind of #944–#951,
// none "Objekt". Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { openEngine, type Operation } from "@sunreye/scene";
import { GABLE } from "./chimneys.harness.ts";
import { bench, clickAt, saved } from "./editor.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** A kind added to the gabled house, the word its label says, the filter that picks it and,
 * where no level lists it, a place on it to click. */
interface Case {
  readonly added: Operation;
  readonly word: string;
  readonly picked: "dach" | "module";
  readonly on?: readonly [number, number, number];
}

const CASES: readonly Case[] = [
  {
    added: { op: "add", object: { kind: "balcony" }, place: { part: 2, edge: 8, offset: 2 } },
    word: "Balkon",
    picked: "dach",
  },
  {
    added: {
      op: "add",
      object: { kind: "opening", opening: "window" },
      place: { part: 2, edge: 8, offset: 6 },
    },
    word: "Fenster",
    picked: "dach",
  },
  {
    added: {
      op: "add",
      object: { kind: "roofChimney" },
      place: { part: 2, face: 11, centre: [2, 2] },
    },
    word: "Schornstein",
    picked: "module",
    on: [2.1, 5.725, 2.1],
  },
  {
    added: {
      op: "add",
      object: { kind: "roofWindow" },
      place: { part: 2, face: 11, centre: [0, 2] },
    },
    word: "Dachflächenfenster",
    picked: "module",
    on: [0.1, 4.425, 2.1],
  },
  {
    added: {
      op: "add",
      object: { kind: "existingPv", width: 2, length: 2 },
      place: { part: 2, face: 11, centre: [-3, 2] },
    },
    word: "Vorhandene PV",
    picked: "module",
  },
  {
    added: {
      op: "add",
      object: { kind: "obstacle", obstacle: { kind: "box" } },
      place: { ground: [-12, 0] },
    },
    word: "Quader",
    picked: "dach",
  },
  {
    added: {
      op: "add",
      object: { kind: "obstacle", obstacle: { kind: "tree", crown: "conifer" } },
      place: { ground: [-12, 8] },
    },
    word: "Baum",
    picked: "dach",
  },
  {
    added: { op: "add", object: { kind: "groundSurface" }, place: { ground: [12, 0] } },
    word: "Bodenfläche",
    picked: "dach",
  },
  {
    added: { op: "add", object: { kind: "fence" }, place: { ground: [0, -12] } },
    word: "Zaun",
    picked: "dach",
  },
  {
    added: { op: "add", object: { kind: "carPlace" }, place: { ground: [0, 12] } },
    word: "Stellplatz",
    picked: "dach",
  },
];

/** The gabled house with every kind, and each one's id. */
interface EveryKind {
  readonly document: string;
  readonly ids: readonly number[];
}

function everyKind(): EveryKind {
  const engine = openEngine(instance.exports);

  const ids = [GABLE, ...CASES.map(({ added }) => added)].map((operation) => {
    const answer = engine.apply(operation);

    if ("refused" in answer) throw new Error(answer.refused.code);

    return answer.created[0] ?? 0;
  });

  return { document: saved(engine), ids: ids.slice(1) };
}

test("in Select a selected item's label names its kind as the inspector does", () => {
  const { document, ids } = everyKind();
  const { editor } = bench(document);

  const said = CASES.map((one, i) => {
    // oxlint-disable-next-line unicorn/no-array-callback-reference -- the editor's own filter.
    editor.filter(one.picked);

    if (one.on === undefined) editor.select(ids[i] ?? 0);
    else clickAt(editor, one.on);

    return editor.view.labels.main?.labels.map(({ says }) => says.name);
  });

  expect(said).toEqual(CASES.map(({ word }) => [word]));
});
