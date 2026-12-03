// The geometry engine in the `pv` WASM artifact (ADRs 2, 30), as typed calls. A reply is a frame
// in linear memory, `ptr << 32 | len`: the header's length, the header as JSON and the meshes'
// bytes, which a mesh in the header names by byte offset and count.

import {
  isAnswer,
  isChecked,
  isCounted,
  isHit,
  isFit,
  isLanded,
  isLined,
  isListed,
  isNearby,
  isPlaced,
  isPowered,
  isSun,
  isReading,
  isRectangle,
  isSaved,
  isTriangles,
  isSilhouette,
  isMaps,
} from "./replies.js";
import { receiver, sender } from "./send.js";
import { years } from "./years.js";

/** @import { Answer, Engine, Id, Maps, Mesh, Operation, Reading, Refused, Silhouette } from "./engine.d.ts" */
/** @import { Failure, Replied, Sent, SentAnswer, SentMaps, Span } from "./replies.js" */

/** @import { Call, Ended, Frame, Handle } from "./send.js" */

/** @type {readonly (keyof Handle)[]} */
const CALLS = [
  "reserve",
  "release",
  "engine_open",
  "engine_save",
  "engine_bake_key",
  "engine_unplaced",
  "engine_load",
  "engine_apply",
  "engine_read",
  "engine_begin",
  "engine_preview",
  "engine_rectangle",
  "engine_kept_free",
  "engine_landing",
  "engine_fit",
  "engine_hand",
  "engine_inputs",
  "engine_pick",
  "engine_nearby",
  "engine_commit",
  "engine_cancel",
  "engine_undo",
  "engine_redo",
  "engine_elements",
  "engine_lines",
  "engine_check",
  "engine_results",
  "engine_sun",
  "engine_year",
  "engine_year_part",
  "engine_year_merge",
  "engine_trace_part",
  "engine_kept",
  "engine_keep",
  "engine_maps",
  "engine_silhouette",
  "engine_surround",
];

/**
 * @param {Readonly<WebAssembly.Exports>} exports
 * @returns {exports is Readonly<WebAssembly.Exports> & Handle}
 */
function isHandle(exports) {
  return (
    exports["memory"] instanceof WebAssembly.Memory &&
    CALLS.every((name) => {
      const value = exports[name];

      // A WASM export that is no memory, global or table is a function.
      return (
        value !== undefined &&
        !(value instanceof WebAssembly.Memory) &&
        !(value instanceof WebAssembly.Global) &&
        !(value instanceof WebAssembly.Table)
      );
    })
  );
}

/**
 * @param {Frame<Replied<Sent>>} sent
 * @returns {Reading | Refused}
 */
function reading({ header, bytes }) {
  if ("refused" in header) return header;

  /** @type {(at: Span) => ArrayBuffer} A copy, so aligned wherever it lay. */
  const cut = ([offset, count]) => bytes.slice(offset, offset + 4 * count).buffer;

  /** @type {[Id, Mesh][]} */
  const meshes = header.ok.meshes.map(({ id, positions, indices, tint, finishes }) => [
    id,
    {
      positions: new Float32Array(cut(positions)),
      indices: new Uint32Array(cut(indices)),
      ...(tint !== undefined && { tint }),
      ...(finishes !== undefined && { finishes }),
    },
  ]);

  return {
    meshes: new Map(meshes),
    derived: new Map(header.ok.derived.map(({ id, ...values }) => [id, values])),
  };
}

/** @type {(sent: Frame<Replied<SentMaps>>) => Maps | Refused} Each face's values copied, so aligned. */
const maps = ({ header, bytes }) =>
  "refused" in header
    ? header
    : {
        faces: header.ok.faces.map(({ values: [offset, count], ...face }) => ({
          ...face,
          values: new Float32Array(bytes.slice(offset, offset + 4 * count).buffer),
        })),
      };

/** @type {(sent: Frame<Replied<Omit<Silhouette, "shade">>>) => Silhouette | Refused} The shade is the bytes after the header. */
const silhouette = ({ header, bytes }) =>
  "refused" in header ? header : { ...header.ok, shade: bytes };

/**
 * @param {Frame<Replied<SentAnswer>>} sent
 * @returns {Answer | Refused}
 */
function answer(sent) {
  const changed = reading(sent);

  if ("refused" in changed || "refused" in sent.header) return sent.header;

  const { created, deleted, warnings, lines } = sent.header.ok;

  return { created, deleted, changed, warnings, lines };
}

/**
 * A reply without meshes: what it tells, or its refusal.
 * @template Told
 * @param {Frame<Replied<Told>>} sent
 * @returns {Told | Refused}
 */
const told = ({ header }) => ("refused" in header ? header : header.ok);

/**
 * @typedef {<Header>(call: Call, input: string, guard: (value: unknown) => value is Header | Failure) => Frame<Header>} Send
 * A call with its input, its reply's frame read.
 */

/**
 * The calls that edit nothing: each answers what it tells or its refusal.
 * @param {Readonly<Handle>} exports
 * @param {Send} send
 * @returns {Pick<Engine, "rectangle" | "keptFree" | "landing" | "fit" | "hand" | "inputs" | "pick" | "nearby" | "results" | "sun" | "maps" | "silhouette" | "surround">}
 */
const toldBy = (exports, send) => ({
  rectangle: (ids) => told(send(exports.engine_rectangle, JSON.stringify(ids), isRectangle)),
  keptFree: (face) => told(send(exports.engine_kept_free, JSON.stringify(face), isTriangles)),
  landing: (landing) => told(send(exports.engine_landing, JSON.stringify(landing), isLanded)),
  fit: (fitting) => told(send(exports.engine_fit, JSON.stringify(fitting), isFit)),
  hand: (limits) => {
    send(exports.engine_hand, JSON.stringify(limits), isCounted);
  },
  inputs: (device) => send(exports.engine_inputs, JSON.stringify(device), isCounted).header.ok,
  pick: (ray) => told(send(exports.engine_pick, JSON.stringify(ray), isHit)),
  nearby: (reach) => told(send(exports.engine_nearby, JSON.stringify(reach), isNearby)),
  results: (instant) => send(exports.engine_results, JSON.stringify(instant), isPowered).header.ok,
  sun: (moment) => send(exports.engine_sun, JSON.stringify(moment), isSun).header.ok,
  maps: (run) => maps(send(exports.engine_maps, JSON.stringify(run), isMaps)),
  silhouette: (id) => silhouette(send(exports.engine_silhouette, JSON.stringify(id), isSilhouette)),
  surround: (neighbours) => {
    send(exports.engine_surround, JSON.stringify(neighbours), isCounted);
  },
});

/**
 * @param {Readonly<WebAssembly.Exports>} exports
 * @returns {Engine}
 */
export function openEngine(exports) {
  if (!isHandle(exports)) throw new TypeError("WASM lacks the engine handle");

  const engine = exports.engine_open();
  const receive = receiver(exports);

  const sendBytes = sender(exports, engine, receive);

  /** @type {Send} */
  const send = (call, input, guard) => sendBytes(call, new TextEncoder().encode(input), guard);

  /** @type {(call: Call) => (operation: Operation) => Answer | Refused} */
  const edit = (call) => (operation) => answer(send(call, JSON.stringify(operation), isAnswer));

  /** @type {(call: Ended) => () => Answer | Refused} */
  const end = (call) => () => answer(receive(call(engine), isAnswer));

  return {
    load: (document) => answer(send(exports.engine_load, document, isAnswer)),
    save: () => told(receive(exports.engine_save(engine), isSaved)),
    bakeKey: () => told(receive(exports.engine_bake_key(engine), isSaved)),
    unplaced: () => told(receive(exports.engine_unplaced(engine), isPlaced)),
    apply: edit(exports.engine_apply),
    begin: edit(exports.engine_begin),
    preview: edit(exports.engine_preview),
    commit: end(exports.engine_commit),
    cancel: end(exports.engine_cancel),
    undo: end(exports.engine_undo),
    redo: end(exports.engine_redo),
    read: (ids) => reading(send(exports.engine_read, JSON.stringify(ids), isReading)),
    ...toldBy(exports, send),
    ...years(exports, send, sendBytes),
    elements: () => receive(exports.engine_elements(engine), isListed).header.ok,
    lines: () => receive(exports.engine_lines(engine), isLined).header.ok,
    check: () => receive(exports.engine_check(engine), isChecked).header.ok,
  };
}
