// A stored scene shown read-only (ADRs 25, 35): the engine's document drawn by the editor's
// renderer, as Home's dashboard shows the saved house. It loads three.js, as `./editor` does; the
// other entries do not. The package's README lists every entry; nothing else of it is public.

export { default as SceneView } from "./editor/SceneView.svelte";

export type { Reader } from "./editor/reader.ts";

export type { SceneFailure } from "./editor/viewing.ts";

export type { SceneObject, SceneObjects } from "./editor/scene-objects.ts";

export type { Pixel, Vec3 } from "./editor/camera.ts";

export type { Flowing, LiveLines } from "./editor/flow-draw.ts";

export type { Place } from "./editor/time.ts";

export type { Weather } from "./scene/scene-weather.ts";

export { speak, type Locale } from "./locale.svelte.ts";
