// What the renderer draws from (#930): the camera, what the mode shows, what picking outlines,
// the mode's handles, the meshes a refusal names, and the roof view's face, the others drawn at
// half opacity, the roof a selected face keeps free, in Wire the strings, and the modules under
// an optimizer or a micro-inverter.
import type { Id, Triangle } from "@sunreye/scene";
import type { Camera } from "./camera.ts";
import type { Handle } from "./gizmo.ts";
import type { Outline } from "./picking.ts";
import type { Mode } from "./filter.ts";
import type { Shown } from "./mode.ts";
import type { DeviceKind } from "./devices.ts";
import type { Wired } from "./wire-draw.ts";
import type { Tinted } from "./module-loss.ts";
import type { TimeShown, WeatherShown } from "./time.ts";

export type Look = {
  readonly camera: Camera;
  readonly outline?: Outline;
  readonly handles?: readonly Handle[];
  readonly red?: readonly Id[];
  /** The meshes not drawn: an equipment object whose device is gone. */
  readonly hidden?: readonly Id[];
  readonly face?: Id;
  readonly keptFree?: readonly Triangle[];
  readonly mode?: Mode;
  /** The filter in force shows the irradiance maps (ADR 37, #1001). */
  readonly mapped?: boolean;
  /** The Strings level: in Wire each string's and AC circuit's modules are tinted and its wiring
   * order drawn. */
  readonly wiring?: Wired | undefined;
  /** Each module under an optimizer or a micro-inverter carries a marker, of a look for each
   * (ADR 34). */
  readonly devices?: {
    readonly [Kind in DeviceKind]?: { readonly marked: readonly Id[] };
  };
  /** The time slider's sun lights the studio and its lamps once it is `lit` (ADR 35 *Light*);
   * none, or not lit, the fixed afternoon. */
  readonly time?: Pick<TimeShown, "sun" | "lit">;
  /** The instant's weather, stored or a trial (ADR 23); none is clear and dry. */
  readonly weather?: Pick<WeatherShown, "weather">;
  /** What is selected: while anything is, the weather leaves out what blurs (ADR 23). */
  readonly selection?: readonly unknown[];
} & Shown &
  Tinted;
