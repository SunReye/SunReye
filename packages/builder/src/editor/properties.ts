// What the inspector offers to set that no handle sizes (#944, ADR 35): the swatches beside a custom
// colour, the coverings, a glass opening's night lights, a ground surface's and a fence's finishes,
// a car's swatches, and the entry each choice sends.
import type { Covering, FenceFinish, Id, Light, SurfaceFinish } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";
import type { Entry } from "./surfaces.ts";

/** A colour offered in one tap, by its name. */
export interface Swatch {
  readonly colour: string;
  readonly name: () => string;
}

/** Common roof colours (ADR 35 *Colours*). */
export const ROOF_SWATCHES: readonly Swatch[] = [
  { colour: "#9c3b26", name: m.editor_swatch_brick_red },
  { colour: "#383e42", name: m.editor_swatch_anthracite },
  { colour: "#1f1f1f", name: m.editor_swatch_black },
  { colour: "#5b3a29", name: m.editor_swatch_brown },
];

/** Common wall colours (ADR 35 *Colours*). */
export const WALL_SWATCHES: readonly Swatch[] = [
  { colour: "#f2f1ec", name: m.editor_swatch_white },
  { colour: "#ede3c8", name: m.editor_swatch_cream },
  { colour: "#a5a5a0", name: m.editor_swatch_grey },
];

/** The toggle a part without its own colour shows pressed: its clay. */
export const CLAY = "clay";

/** Every covering, in the order offered; none is unknown. */
export const COVERINGS = {
  tiles: m.editor_covering_tiles,
  slate: m.editor_covering_slate,
  sheetMetal: m.editor_covering_sheet_metal,
  bitumen: m.editor_covering_bitumen,
  glass: m.editor_covering_glass,
} satisfies Record<Covering, () => string>;

/** The toggle a face without a covering shows pressed. */
export const UNKNOWN = "unknown";

const isCovering = (value: string): value is Covering => value in COVERINGS;

/** What a choice in the inspector sends: one property of one element. */
export type Settable = Exclude<Entry, { readonly day: string } | { readonly field: string }>;

/** The colour in force where no swatch is it: the custom field shows it. */
export const ownOf = (current: string | undefined, swatches: readonly Swatch[]): string =>
  current === undefined || swatches.some(({ colour }) => colour === current) ? "" : current;

/** A colour chosen for `id`: the clay clears it; a pressed toggle tapped again, "", is none. */
export function coloured(
  ids: readonly Id[],
  property: "roofColour" | "wallColour",
  chosen: string,
): Settable | undefined {
  if (chosen === "") return undefined;

  return chosen === CLAY ? { ids, property } : { ids, property, value: chosen };
}

/** A covering chosen for faces `ids`: unknown clears it. */
export function covered(ids: readonly Id[], chosen: string): Settable | undefined {
  if (chosen === UNKNOWN) return { ids, property: "covering" };

  return isCovering(chosen) ? { ids, property: "covering", value: chosen } : undefined;
}

/** A glass opening's night lights, in the order offered (ADR 35 *Night light per opening*). */
export const LIGHTS = (): readonly (readonly [Light, string])[] => [
  ["auto", m.editor_light_auto()],
  ["on", m.editor_light_on()],
  ["off", m.editor_light_off()],
];

/** A night light chosen for openings `ids`: auto clears it. */
export const lit = (ids: readonly Id[], chosen: Light): Settable =>
  chosen === "auto" ? { ids, property: "light" } : { ids, property: "light", value: chosen };

/** A name typed for building `id`: blank clears it, so it is numbered again. */
export const renamed = (id: Id, text: string): Settable =>
  text.trim() === ""
    ? { ids: [id], property: "name" }
    : { ids: [id], property: "name", value: text };

/** A mark ticked or not: not ticked clears it. */
export const marked = (
  ids: readonly Id[],
  property: "open" | "pitchConfirmed",
  ticked: boolean,
): Settable => (ticked ? { ids, property, value: true } : { ids, property });

/** A ground surface's finishes, in the order offered. */
export const SURFACE_FINISHES = {
  lawn: m.editor_finish_lawn,
  paving: m.editor_finish_paving,
  driveway: m.editor_finish_driveway,
  gravel: m.editor_finish_gravel,
  path: m.editor_finish_path,
} satisfies Record<SurfaceFinish, () => string>;

/** A fence's finishes, in the order offered. */
export const FENCE_FINISHES = {
  wood: m.editor_finish_wood,
  metal: m.editor_finish_metal,
  wall: m.editor_finish_wall,
} satisfies Record<FenceFinish, () => string>;

const isFinish = (value: string): value is SurfaceFinish | FenceFinish =>
  value in SURFACE_FINISHES || value in FENCE_FINISHES;

/** A finish chosen for `ids`; a pressed toggle tapped again, "", is none. */
export const finished = (ids: readonly Id[], chosen: string): Settable | undefined =>
  isFinish(chosen) ? { ids, property: "finish", value: chosen } : undefined;

/** Common car colours. */
export const CAR_SWATCHES: readonly Swatch[] = [
  { colour: "#f4f4f2", name: m.editor_swatch_white },
  { colour: "#1c1d1f", name: m.editor_swatch_black },
  { colour: "#b9bcc0", name: m.editor_swatch_silver },
  { colour: "#a3221c", name: m.editor_swatch_red },
  { colour: "#1f3f73", name: m.editor_swatch_blue },
];

/** A car colour chosen for car place `id`: the clay toggle, the default paint, clears it. */
export function painted(id: Id, chosen: string): Settable | undefined {
  if (chosen === "") return undefined;

  return chosen === CLAY
    ? { ids: [id], property: "colour" }
    : { ids: [id], property: "colour", value: chosen };
}
