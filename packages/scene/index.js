// The geometry engine (ADR 30): the scene, its operations and its file format run in the `pv`
// WASM artifact; this is the wrapper that opens an engine in it.

export { openEngine } from "./engine.js";
