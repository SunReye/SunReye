// What the renderer draws from (#930): the camera, what the mode shows, what picking outlines,
// the mode's handles, the meshes a refusal names, and the roof view's face, the others drawn at
// half opacity, and the roof a selected face keeps free.
import type { Id, Triangle } from "@sunreye/scene";
import type { Camera } from "./camera.ts";
import type { Handle } from "./gizmo.ts";
import type { Outline } from "./picking.ts";
import type { Shown } from "./mode.ts";

export type Look = {
  readonly camera: Camera;
  readonly outline?: Outline;
  readonly handles?: readonly Handle[];
  readonly red?: readonly Id[];
  readonly face?: Id;
  readonly keptFree?: readonly Triangle[];
} & Shown;
