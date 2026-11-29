// What the renderer draws from (#930): the camera, what the mode shows, what picking outlines,
// the mode's handles, the meshes a refusal names, and the roof view's face, the others drawn at
// half opacity, the roof a selected face keeps free, and in Wire the strings.
import type { Id, Triangle } from "@sunreye/scene";
import type { Camera } from "./camera.ts";
import type { Handle } from "./gizmo.ts";
import type { Outline } from "./picking.ts";
import type { Mode } from "./filter.ts";
import type { Shown } from "./mode.ts";
import type { Strung } from "./wire-draw.ts";

export type Look = {
  readonly camera: Camera;
  readonly outline?: Outline;
  readonly handles?: readonly Handle[];
  readonly red?: readonly Id[];
  readonly face?: Id;
  readonly keptFree?: readonly Triangle[];
  readonly mode?: Mode;
  /** The Strings level: in Wire each string's modules are tinted and its wiring order drawn. */
  readonly wiring?: { readonly strings: readonly Strung[] } | undefined;
} & Shown;
