// The engine's WASM artifact in the browser (ADR 30): `@sunreye/pv-wasm`'s build, instantiated
// once for the engines an editor opens in it.
import wasm from "@sunreye/pv-wasm/pv.wasm?url";

/** Fetches the artifact and instantiates it: its exports open engines (`@sunreye/scene`). */
export async function fetchWasm(): Promise<WebAssembly.Exports> {
  const response = await fetch(wasm);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());

  return instance.exports;
}
