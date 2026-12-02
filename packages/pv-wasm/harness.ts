// The engine handle the glue crate exports, driven raw (ADRs 2, 30): the exports, and a reply as a
// frame of a JSON header and the meshes' bytes.

export type Call = (engine: number, input: number, inputLen: number) => bigint;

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
  readonly engine_check: Ended;
  readonly engine_results: Call;
  readonly engine_year: Call;
  readonly engine_year_part: Call;
  readonly engine_year_merge: Call;
  readonly engine_kept: Call;
  readonly engine_keep: Call;
  readonly engine_maps: Call;
  readonly engine_surround: Call;
}

export interface Reply {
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
  "engine_check",
  "engine_results",
  "engine_year",
  "engine_year_part",
  "engine_year_merge",
  "engine_kept",
  "engine_keep",
  "engine_maps",
  "engine_surround",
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

export const wasm = handle(instance.exports);

/** A reply's header and the bytes after it, copied out of linear memory. */
export function frame(packed: bigint): Reply {
  const [ptr, len] = [Number(packed >> 32n), Number(packed & 0xffff_ffffn)];
  const bytes = new Uint8Array(wasm.memory.buffer, ptr, len).slice();

  wasm.release(ptr, len);

  const headerLen = new DataView(bytes.buffer).getUint32(0, true);
  const header: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headerLen)));

  return { header, payload: bytes.subarray(4 + headerLen) };
}

export function send(call: Call, engine: number, input: string): Reply {
  const encoded = new TextEncoder().encode(input);
  const at = wasm.reserve(encoded.length);

  new Uint8Array(wasm.memory.buffer, at, encoded.length).set(encoded);

  const packed = call(engine, at, encoded.length);

  wasm.release(at, encoded.length);

  return frame(packed);
}

/** Which of `ok`, `refused` and `error` a reply is. */
export const kind = ({ header }: Reply) => Object.keys(header instanceof Object ? header : {});
