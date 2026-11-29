// The gestures of the handles on what stands on a wall (ADR 35, #945, #947): an opening's and a
// balcony's, each kept on its wall by the engine. Loads no three.js.
import type { Ray } from "./camera.ts";
import type { Gesture } from "./gesture.ts";
import { balconyGesture, onBalcony, type BalconySizer } from "./balcony-handles.ts";
import { onOpening, openingGesture, type OpeningHandle } from "./opening-handles.ts";

/** A handle on what stands on a wall. */
export type WallHandle = OpeningHandle | BalconySizer;

/** Whether `handle` is an opening's or a balcony's. */
export const onWall = (handle: { readonly handle: string }): handle is WallHandle =>
  onOpening(handle) || onBalcony(handle);

/** The gesture of a press on `handle` along `ray`; none where its drag misses what it runs on. */
export const wallGesture = (handle: WallHandle, ray: Ray): Gesture | undefined =>
  onBalcony(handle) ? balconyGesture(handle, ray) : openingGesture(handle, ray);
