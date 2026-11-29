// The gesture of a press on an item's own handle (ADR 35): one on a wall, a roof chimney's, an
// obstacle's or a module field's. Their handles' names differ, so the name tells whose a handle is.
import type { Ray } from "./camera.ts";
import { fieldGesture, onField, type FieldSizer } from "./field-handles.ts";
import { roofGesture, onRoofItem, type RoofHandle } from "./roof-handles.ts";
import type { Gesture } from "./gesture.ts";
import { obstacleGesture, onObstacle, type GroundSizer } from "./obstacle-handles.ts";
import { onWall, wallGesture, type WallHandle } from "./wall-gestures.ts";

export type ItemHandle = WallHandle | RoofHandle | GroundSizer | FieldSizer;

/** Whether `handle` is an item's own. */
export const onItem = (handle: { readonly handle: string }): handle is ItemHandle =>
  onWall(handle) || onRoofItem(handle) || onObstacle(handle) || onField(handle);

/** The gesture of a press on the item's handle `handle` along `ray`. */
export function itemGesture(handle: Readonly<ItemHandle>, ray: Ray): Gesture | undefined {
  if (onWall(handle)) return wallGesture(handle, ray);

  if (onField(handle)) return fieldGesture(handle, ray);

  return onRoofItem(handle) ? roofGesture(handle, ray) : obstacleGesture(handle, ray);
}
