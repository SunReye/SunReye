// The engine's WASM artifact in the browser (ADR 30): `@sunreye/pv-wasm`'s build, instantiated
// once for the engines an editor opens in it.
import wasm from "@sunreye/pv-wasm/pv.wasm?url";

/** Fetches the artifact and instantiates it: its exports open engines (`@sunreye/scene`). */
export async function fetchWasm(): Promise<WebAssembly.Exports> {
  const response = await fetch(wasm);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());

  return instance.exports;
}

/** The artifact compiled once, instantiated for the page's engines, with its bytes: the page's
 * results Workers take the compiled module, and their kept layers are keyed by the bytes. */
export async function fetchModule(): Promise<{
  readonly exports: WebAssembly.Exports;
  readonly module: WebAssembly.Module;
  readonly bytes: Uint8Array<ArrayBuffer>;
}> {
  const bytes = new Uint8Array(await (await fetch(wasm)).arrayBuffer());
  const module = await WebAssembly.compile(bytes);
  const { exports } = await WebAssembly.instantiate(module);

  return { exports, module, bytes };
}
