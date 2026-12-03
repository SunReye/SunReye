// A call into the engine handle and its reply (ADR 30): the input copied into linear memory, the
// reply's frame copied out of it, its header read and a failure thrown.

/** @import { Failure } from "./replies.js" */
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
 * @property {Ended} engine_bake_key
 * @property {Ended} engine_unplaced
 * @property {Call} engine_load
 * @property {Call} engine_apply
 * @property {Call} engine_read
 * @property {Call} engine_begin
 * @property {Call} engine_preview
 * @property {Call} engine_rectangle
 * @property {Call} engine_kept_free
 * @property {Call} engine_landing
 * @property {Call} engine_fit
 * @property {Call} engine_hand
 * @property {Call} engine_inputs
 * @property {Call} engine_pick
 * @property {Call} engine_nearby
 * @property {Ended} engine_commit
 * @property {Ended} engine_cancel
 * @property {Ended} engine_undo
 * @property {Ended} engine_redo
 * @property {Ended} engine_elements
 * @property {Ended} engine_lines
 * @property {Call} engine_results
 * @property {Call} engine_sun
 * @property {Call} engine_year
 * @property {Call} engine_year_part
 * @property {Call} engine_year_merge
 * @property {Call} engine_trace_part
 * @property {Call} engine_maps
 * @property {Call} engine_silhouette
 * @property {Call} engine_surround
 * @property {Ended} engine_check
 */

/**
 * A reply that is no failure: its header and the bytes after it.
 * @template Header
 * @typedef {{ readonly header: Header, readonly bytes: Uint8Array<ArrayBuffer> }} Frame
 */

/**
 * Reads a reply's frame, copied out of linear memory, and throws a failure.
 * @param {Readonly<Handle>} wasm
 */
export const receiver =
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
 * Sends a call's input as bytes to engine `engine`, and reads its reply with `receive`.
 * @param {Readonly<Handle>} exports
 * @param {number} engine
 * @param {ReturnType<typeof receiver>} receive
 */
export const sender =
  (exports, engine, receive) =>
  /**
   * @template Header
   * @param {Call} call
   * @param {Uint8Array} encoded
   * @param {(value: unknown) => value is Header | Failure} guard
   * @returns {Frame<Header>}
   */
  (call, encoded, guard) => {
    const at = exports.reserve(encoded.length);

    new Uint8Array(exports.memory.buffer, at, encoded.length).set(encoded);

    const packed = call(engine, at, encoded.length);

    exports.release(at, encoded.length);

    return receive(packed, guard);
  };
