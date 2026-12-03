// The editor on the geometry engine (ADRs 30, 31, 32): one canvas of its controller with its
// modes and Save, the engine's WASM artifact it opens its engine in, and the store its host keeps
// the layout in.

export { default as Editor } from "../editor/Editor.svelte";

export { fetchModule, fetchWasm } from "../editor/wasm.ts";

export { BUILDER_SIZE } from "../editor/layout.svelte.ts";

export type { Kept, LayoutVersion, Store, Unkept } from "../editor/session.ts";

export { EQUIPMENT_KINDS, type Filter } from "../editor/filter.ts";

export type { Garage, Loadpoint } from "../editor/garage.ts";

export type { Level, Levels } from "../editor/surfaces.ts";

export { keyed } from "../editor/key.ts";

export type { Inverter } from "../editor/strings.ts";

export type { PlantDevice } from "../editor/equipment-adding.ts";

export type { MapFeed, MapNote } from "../maps/sight.ts";

export type { Place, Production, StoredWeather } from "../editor/time.ts";

export type { StringDay } from "../editor/production.ts";

export type { StoredCorrection } from "../editor/corrected.ts";

export type { Timed } from "../editor/opening.ts";

export type { Corners } from "../editor/renderer.ts";
