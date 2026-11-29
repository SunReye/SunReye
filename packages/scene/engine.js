// The geometry engine in the `pv` WASM artifact (ADRs 2, 30), as typed calls. A reply is a frame
// in linear memory, `ptr << 32 | len`: the header's length, the header as JSON and the meshes'
// bytes, which a mesh in the header names by byte offset and count.

/** @import { Answer, Derived, Element, Engine, Hit, Id, Mesh, Nearby, Notice, Operation, Reading, Rectangle, Refused, Triangle } from "./engine.d.ts" */

/** @typedef {NonNullable<Mesh["finishes"]>} Finishes An item's mesh's runs. */

/** @typedef {(engine: number, input: number, inputLen: number) => bigint} Call */

/** @typedef {(engine: number) => bigint} Ended A call without arguments. */

/**
 * The engine handle's ABI in crates/pv-wasm.
 * @typedef {object} Handle
 * @property {WebAssembly.Memory} memory
 * @property {(len: number) => number} reserve
 * @property {(ptr: number, len: number) => void} release
 * @property {() => number} engine_open
 * @property {Ended} engine_save
 * @property {Call} engine_load
 * @property {Call} engine_apply
 * @property {Call} engine_read
 * @property {Call} engine_begin
 * @property {Call} engine_preview
 * @property {Call} engine_rectangle
 * @property {Call} engine_kept_free
 * @property {Call} engine_hand
 * @property {Call} engine_inputs
 * @property {Call} engine_pick
 * @property {Call} engine_nearby
 * @property {Ended} engine_commit
 * @property {Ended} engine_cancel
 * @property {Ended} engine_undo
 * @property {Ended} engine_redo
 * @property {Ended} engine_elements
 */

/** @typedef {readonly [offset: number, count: number]} Span Bytes after the header. */

/**
 * A reading in a header.
 * @typedef {{
 *   readonly meshes: readonly { readonly id: Id, readonly positions: Span, readonly indices: Span, readonly tint?: string, readonly finishes?: Finishes }[],
 *   readonly derived: readonly (Derived & { readonly id: Id })[],
 * }} Sent
 */

/**
 * @typedef {Sent & {
 *   readonly created: readonly Id[],
 *   readonly deleted: readonly Id[],
 *   readonly warnings: readonly Notice[],
 * }} SentAnswer
 */

/** @typedef {{ readonly error: string }} Failure A call the host got wrong. */

/**
 * @template T
 * @typedef {{ readonly ok: T } | Refused} Replied
 */

/**
 * A reply that is no failure: its header and the bytes after it.
 * @template Header
 * @typedef {{ readonly header: Header, readonly bytes: Uint8Array<ArrayBuffer> }} Frame
 */

/** @type {readonly (keyof Handle)[]} */
const CALLS = [
  "reserve",
  "release",
  "engine_open",
  "engine_save",
  "engine_load",
  "engine_apply",
  "engine_read",
  "engine_begin",
  "engine_preview",
  "engine_rectangle",
  "engine_kept_free",
  "engine_hand",
  "engine_inputs",
  "engine_pick",
  "engine_nearby",
  "engine_commit",
  "engine_cancel",
  "engine_undo",
  "engine_redo",
  "engine_elements",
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

// The glue crate's own shape is trusted past the top level.

/** @type {(value: unknown) => boolean} */
const isReply = (value) =>
  value instanceof Object && ("ok" in value || "refused" in value || "error" in value);

/** @type {(value: unknown) => value is Replied<SentAnswer> | Failure} */
const isAnswer = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Sent> | Failure} */
const isReading = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Rectangle> | Failure} */
const isRectangle = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<readonly Triangle[]> | Failure} */
const isTriangles = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Hit | null> | Failure} */
const isHit = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Nearby> | Failure} */
const isNearby = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: readonly Element[] } | Failure} */
const isListed = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<string> | Failure} */
const isSaved = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: number | null } | Failure} A count, or none. */
const isCounted = (value) => isReply(value);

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

/**
 * @param {Frame<Replied<SentAnswer>>} sent
 * @returns {Answer | Refused}
 */
function answer(sent) {
  const changed = reading(sent);

  if ("refused" in changed || "refused" in sent.header) return sent.header;

  const { created, deleted, warnings } = sent.header.ok;

  return { created, deleted, changed, warnings };
}

/**
 * A reply without meshes: what it tells, or its refusal.
 * @template Told
 * @param {Frame<Replied<Told>>} sent
 * @returns {Told | Refused}
 */
const told = ({ header }) => ("refused" in header ? header : header.ok);

/**
 * Reads a reply's frame, copied out of linear memory, and throws a failure.
 * @param {Readonly<Handle>} wasm
 */
const receiver =
  (wasm) =>
  /**
   * @template Header
   * @param {bigint} packed
   * @param {(value: unknown) => value is Header | Failure} guard
   * @returns {Frame<Header>}
   */
  (packed, guard) => {
    const [ptr, len] = [Number(packed >> 32n), Number(packed & 0xffff_ffffn)];
    // Read after the call: memory that grew during it has a new buffer.
    const reply = new Uint8Array(wasm.memory.buffer, ptr, len).slice();

    wasm.release(ptr, len);

    const end = 4 + new DataView(reply.buffer).getUint32(0, true);
    const text = new TextDecoder().decode(reply.subarray(4, end));
    /** @type {unknown} */
    const header = JSON.parse(text);

    if (!guard(header)) throw new TypeError(`the engine replied ${text}`);

    if ("error" in header) throw new Error(header.error);

    return { header, bytes: reply.subarray(end) };
  };

/**
 * @typedef {<Header>(call: Call, input: string, guard: (value: unknown) => value is Header | Failure) => Frame<Header>} Send
 * A call with its input, its reply's frame read.
 */

/**
 * The calls that edit nothing: each answers what it tells or its refusal.
 * @param {Readonly<Handle>} exports
 * @param {Send} send
 * @returns {Pick<Engine, "rectangle" | "keptFree" | "hand" | "inputs" | "pick" | "nearby">}
 */
const toldBy = (exports, send) => ({
  rectangle: (ids) => told(send(exports.engine_rectangle, JSON.stringify(ids), isRectangle)),
  keptFree: (face) => told(send(exports.engine_kept_free, JSON.stringify(face), isTriangles)),
  hand: (limits) => {
    send(exports.engine_hand, JSON.stringify(limits), isCounted);
  },
  inputs: (device) => send(exports.engine_inputs, JSON.stringify(device), isCounted).header.ok,
  pick: (ray) => told(send(exports.engine_pick, JSON.stringify(ray), isHit)),
  nearby: (reach) => told(send(exports.engine_nearby, JSON.stringify(reach), isNearby)),
});

/**
 * @param {Readonly<WebAssembly.Exports>} exports
 * @returns {Engine}
 */
export function openEngine(exports) {
  if (!isHandle(exports)) throw new TypeError("WASM lacks the engine handle");

  const engine = exports.engine_open();
  const receive = receiver(exports);

  /**
   * @template Header
   * @param {Call} call
   * @param {string} input
   * @param {(value: unknown) => value is Header | Failure} guard
   * @returns {Frame<Header>}
   */
  const send = (call, input, guard) => {
    const encoded = new TextEncoder().encode(input);
    const at = exports.reserve(encoded.length);

    new Uint8Array(exports.memory.buffer, at, encoded.length).set(encoded);

    const packed = call(engine, at, encoded.length);

    exports.release(at, encoded.length);

    return receive(packed, guard);
  };

  /** @type {(call: Call) => (operation: Operation) => Answer | Refused} */
  const edit = (call) => (operation) => answer(send(call, JSON.stringify(operation), isAnswer));

  /** @type {(call: Ended) => () => Answer | Refused} */
  const end = (call) => () => answer(receive(call(engine), isAnswer));

  return {
    load: (document) => answer(send(exports.engine_load, document, isAnswer)),
    save: () => told(receive(exports.engine_save(engine), isSaved)),
    apply: edit(exports.engine_apply),
    begin: edit(exports.engine_begin),
    preview: edit(exports.engine_preview),
    commit: end(exports.engine_commit),
    cancel: end(exports.engine_cancel),
    undo: end(exports.engine_undo),
    redo: end(exports.engine_redo),
    read: (ids) => reading(send(exports.engine_read, JSON.stringify(ids), isReading)),
    ...toldBy(exports, send),
    elements: () => receive(exports.engine_elements(engine), isListed).header.ok,
  };
}
