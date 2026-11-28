// What a consumer's screens read of the canvas before it loads, or without it (ADRs 23, 25): the
// engine's artifact fetched, an instant's weather as the scene reads it, and the warm-up.
// Loads no three.js.

export { codeKind, snowLies, type Weather } from "../scene/scene-weather.ts";

export { fetchWasm } from "../editor/wasm.ts";

export type { SceneFailure } from "../editor/viewing.ts";

export { idle, rememberedWebgl2, rememberWebgl2, warm } from "../scene/warm.ts";
