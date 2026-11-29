// The gesture of a press on an item's own handle (ADR 35): one on a wall, a roof chimney's or an
// obstacle's. Their handles' names differ, so the name tells whose a handle is.
import type { Ray } from "./camera.ts";
import { chimneyGesture, onChimney, type ChimneyHandle } from "./chimney-handles.ts";
import type { Gesture } from "./gesture.ts";
import { obstacleGesture, onObstacle, type ObstacleHandle } from "./obstacle-handles.ts";
import { onWall, wallGesture, type WallHandle } from "./wall-gestures.ts";

export type ItemHandle = WallHandle | ChimneyHandle | ObstacleHandle;

/** Whether `handle` is an item's own. */
export const onItem = (handle: { readonly handle: string }): handle is ItemHandle =>
  onWall(handle) || onChimney(handle) || onObstacle(handle);

/** The gesture of a press on the item's handle `handle` along `ray`. */
export function itemGesture(handle: Readonly<ItemHandle>, ray: Ray): Gesture | undefined {
  if (onWall(handle)) return wallGesture(handle, ray);

  return onChimney(handle) ? chimneyGesture(handle, ray) : obstacleGesture(handle, ray);
}
