// The engine handle the glue crate exports (ADRs 2, 30), driven raw: a reply is a frame of a JSON
// header and the meshes' bytes. `@sunreye/scene` is the typed wrapper a consumer uses.

import { expect, test } from "bun:test";

type Call = (engine: number, input: number, inputLen: number) => bigint;

type Ended = (engine: number) => bigint;

interface Handle {
  readonly memory: WebAssembly.Memory;
  readonly reserve: (len: number) => number;
  readonly release: (ptr: number, len: number) => void;
  readonly engine_open: () => number;
  readonly engine_load: Call;
  readonly engine_apply: Call;
  readonly engine_read: Call;
  readonly engine_begin: Call;
  readonly engine_preview: Call;
  readonly engine_rectangle: Call;
  readonly engine_save: Ended;
  readonly engine_commit: Ended;
  readonly engine_cancel: Ended;
  readonly engine_undo: Ended;
  readonly engine_redo: Ended;
}

interface Reply {
  readonly header: unknown;
  readonly payload: Uint8Array;
}

const CALLS = [
  "reserve",
  "release",
  "engine_open",
  "engine_load",
  "engine_apply",
  "engine_read",
  "engine_begin",
  "engine_preview",
  "engine_rectangle",
  "engine_save",
  "engine_commit",
  "engine_cancel",
  "engine_undo",
  "engine_redo",
];

const isHandle = (
  exports: Readonly<WebAssembly.Exports>,
): exports is Readonly<WebAssembly.Exports> & Handle =>
  exports["memory"] instanceof WebAssembly.Memory &&
  CALLS.every((name) => exports[name] !== undefined);

function handle(exports: Readonly<WebAssembly.Exports>): Handle {
  if (!isHandle(exports)) throw new TypeError("pv WASM lacks the engine handle");

  return exports;
}

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("dist/pv.wasm", import.meta.url)).bytes(),
);

const wasm = handle(instance.exports);

/** A reply's header and the bytes after it, copied out of linear memory. */
function frame(packed: bigint): Reply {
  const [ptr, len] = [Number(packed >> 32n), Number(packed & 0xffff_ffffn)];
  const bytes = new Uint8Array(wasm.memory.buffer, ptr, len).slice();

  wasm.release(ptr, len);

  const headerLen = new DataView(bytes.buffer).getUint32(0, true);
  const header: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headerLen)));

  return { header, payload: bytes.subarray(4 + headerLen) };
}

function send(call: Call, engine: number, input: string): Reply {
  const encoded = new TextEncoder().encode(input);
  const at = wasm.reserve(encoded.length);

  new Uint8Array(wasm.memory.buffer, at, encoded.length).set(encoded);

  const packed = call(engine, at, encoded.length);

  wasm.release(at, encoded.length);

  return frame(packed);
}

/** Which of `ok`, `refused` and `error` a reply is. */
const kind = ({ header }: Reply) => Object.keys(header instanceof Object ? header : {});

const EMPTY = '{"version":1,"nextId":1,"scene":{"buildings":[]}}';

const DRAWN =
  '{"version":1,"nextId":12,"scene":{"buildings":[{"id":1,' +
  '"points":[{"id":3,"x":4.0,"z":-3.0},{"id":4,"x":0.0,"z":-3.0},' +
  '{"id":5,"x":0.0,"z":0.0},{"id":6,"x":4.0,"z":0.0}],' +
  '"edges":[{"id":7,"from":3,"to":4},{"id":8,"from":4,"to":5},' +
  '{"id":9,"from":5,"to":6},{"id":10,"from":6,"to":3}],' +
  '"parts":[{"id":2,"wallLine":[{"edge":7,"overhang":0.3},{"edge":8,"overhang":0.3},' +
  '{"edge":9,"overhang":0.3},{"edge":10,"overhang":0.3}],"eaveHeight":2.5,' +
  '"faces":[{"id":11,"pitch":0.0,"height":2.5}]}]}]}}';

const RECTANGLE = JSON.stringify({
  op: "drawRectangle",
  corners: [
    [4, -3],
    [0, 0],
  ],
  eaveHeight: 2.5,
});

/** The values a drawn rectangle answers with: its part, points, edges and face. */
const VALUES = [
  { id: 2, kind: "part", eaveHeight: 2.5, ridgeHeight: 2.5 },
  { id: 3, kind: "point", x: 4, z: -3 },
  { id: 4, kind: "point", x: 0, z: -3 },
  { id: 5, kind: "point", x: 0, z: 0 },
  { id: 6, kind: "point", x: 4, z: 0 },
  { id: 7, kind: "edge", from: 3, to: 4, length: 4 },
  { id: 8, kind: "edge", from: 4, to: 5, length: 3 },
  { id: 9, kind: "edge", from: 5, to: 6, length: 4 },
  { id: 10, kind: "edge", from: 6, to: 3, length: 3 },
  { id: 11, kind: "face", pitch: 0 },
];

test("an engine handle loads a document, draws a rectangle and saves", () => {
  const engine = wasm.engine_open();

  expect(send(wasm.engine_load, engine, EMPTY)).toEqual({
    header: { ok: { created: [], deleted: [], meshes: [], derived: [], warnings: [] } },
    payload: new Uint8Array(),
  });

  const { header, payload } = send(wasm.engine_apply, engine, RECTANGLE);

  expect(header).toMatchObject({
    ok: {
      created: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      deleted: [],
      warnings: [],
      derived: VALUES,
      meshes: [
        { id: 7, positions: [0, 12], indices: [48, 6] },
        { id: 8, positions: [72, 12], indices: [120, 6] },
        { id: 9, positions: [144, 12], indices: [192, 6] },
        { id: 10, positions: [216, 12], indices: [264, 6] },
        { id: 11, positions: [288, 12], indices: [336, 6] },
      ],
    },
  });
  // The meshes cross as bytes: the roof face's corners, 0.3 m past the walls, and its two
  // triangles.
  expect([...new Float32Array(payload.slice(288, 336).buffer)]).toEqual(
    [4.3, 2.5, -3.3, -0.3, 2.5, -3.3, -0.3, 2.5, 0.3, 4.3, 2.5, 0.3].map((at) => Math.fround(at)),
  );
  expect([...new Uint32Array(payload.slice(336, 360).buffer)]).toEqual([0, 1, 2, 0, 2, 3]);
  expect(payload).toHaveLength(360);

  expect(frame(wasm.engine_save(engine)).header).toEqual({ ok: DRAWN });
  // A call that edits nothing: the smallest rectangle around the building, for a ready roof.
  expect(send(wasm.engine_rectangle, engine, "[1]").header).toEqual({
    ok: { corner: [0, -3], width: 4, depth: 3, turn: 0 },
  });
  expect(send(wasm.engine_rectangle, engine, "[11]").header).toEqual({
    refused: { code: "wrong_kind", ids: [11] },
  });
});

const moved = (east: number) => JSON.stringify({ op: "move", ids: [1], offset: [east, 0] });

/** Where a reply's first mesh, the north wall, starts: its first corner's x. */
const shown = ({ payload }: Reply) => new Float32Array(payload.slice(0, 4).buffer)[0];

test("an engine handle drags a move, commits it and takes it back", () => {
  const engine = wasm.engine_open();

  send(wasm.engine_apply, engine, RECTANGLE);

  expect(shown(send(wasm.engine_begin, engine, moved(1)))).toBe(5);
  expect(send(wasm.engine_apply, engine, RECTANGLE).header).toEqual({
    refused: { code: "drag_running", ids: [] },
  });
  expect(frame(wasm.engine_save(engine)).header).toEqual({
    refused: { code: "drag_running", ids: [] },
  });
  expect(shown(send(wasm.engine_preview, engine, moved(2)))).toBe(6);
  // A refused preview leaves the last valid one shown.
  expect(send(wasm.engine_preview, engine, moved(2).replace("[1]", "[40]")).header).toEqual({
    refused: { code: "unknown_id", ids: [40] },
  });
  expect(frame(wasm.engine_commit(engine)).header).toEqual({
    ok: { created: [], deleted: [], meshes: [], derived: [], warnings: [] },
  });
  expect(frame(wasm.engine_save(engine)).header).toEqual({
    ok: DRAWN.replace('"x":4.0,"z":-3.0', '"x":6.0,"z":-3.0')
      .replace('"x":0.0,"z":-3.0', '"x":2.0,"z":-3.0')
      .replace('"x":0.0,"z":0.0', '"x":2.0,"z":0.0')
      .replace('"x":4.0,"z":0.0', '"x":6.0,"z":0.0'),
  });

  expect(shown(frame(wasm.engine_undo(engine)))).toBe(4);
  expect(frame(wasm.engine_save(engine)).header).toEqual({ ok: DRAWN });
  expect(shown(frame(wasm.engine_redo(engine)))).toBe(6);
  expect(frame(wasm.engine_redo(engine)).header).toEqual({
    refused: { code: "nothing_to_redo", ids: [] },
  });

  send(wasm.engine_begin, engine, moved(-9));

  expect(shown(frame(wasm.engine_cancel(engine)))).toBe(6);
  expect(frame(wasm.engine_cancel(engine)).header).toEqual({
    refused: { code: "no_drag", ids: [] },
  });
  expect(frame(wasm.engine_undo(99)).header).toEqual({ error: "no such engine" });
});

test("each engine handle owns its own scene", () => {
  const [first, second] = [wasm.engine_open(), wasm.engine_open()];

  send(wasm.engine_apply, first, RECTANGLE);

  expect(frame(wasm.engine_save(second)).header).toEqual({ ok: EMPTY });
  expect(send(wasm.engine_read, first, "[11]").header).toMatchObject({
    ok: { meshes: [{ id: 11 }], derived: [{ id: 11 }] },
  });
});

test("a refusal is a reply of its code and ids, a broken call an error", () => {
  const engine = wasm.engine_open();

  expect(send(wasm.engine_read, engine, "[5,6]").header).toEqual({
    refused: { code: "unknown_id", ids: [5, 6] },
  });
  expect(send(wasm.engine_load, engine, '{"version":2}').header).toEqual({
    refused: { code: "unknown_format_version", ids: [] },
  });
  expect(kind(send(wasm.engine_apply, engine, '{"op":"levitate"}'))).toEqual(["error"]);
  expect(kind(send(wasm.engine_apply, engine, RECTANGLE.replace("}", ',"roof":"gable"}')))).toEqual(
    ["error"],
  );
  expect(kind(send(wasm.engine_read, engine, "[1.5]"))).toEqual(["error"]);
  expect(frame(wasm.engine_save(0)).header).toEqual({ error: "no such engine" });
  expect(send(wasm.engine_apply, 99, RECTANGLE).header).toEqual({ error: "no such engine" });
});
