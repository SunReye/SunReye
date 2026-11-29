// What the inspector offers to set that no handle sizes (#944, ADR 35): the swatches beside a custom
// colour, the coverings, a glass opening's night lights, and the entry each choice sends.
import type { Covering, Id, Light } from "@sunreye/scene";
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
  id: Id,
  property: "roofColour" | "wallColour",
  chosen: string,
): Settable | undefined {
  if (chosen === "") return undefined;

  return chosen === CLAY ? { ids: [id], property } : { ids: [id], property, value: chosen };
}

/** A covering chosen for face `id`: unknown clears it. */
export function covered(id: Id, chosen: string): Settable | undefined {
  if (chosen === UNKNOWN) return { ids: [id], property: "covering" };

  return isCovering(chosen) ? { ids: [id], property: "covering", value: chosen } : undefined;
}

/** A glass opening's night lights, in the order offered (ADR 35 *Night light per opening*). */
export const LIGHTS = (): readonly (readonly [Light, string])[] => [
  ["auto", m.editor_light_auto()],
  ["on", m.editor_light_on()],
  ["off", m.editor_light_off()],
];

/** A night light chosen for opening `id`: auto clears it. */
export const lit = (id: Id, chosen: Light): Settable =>
  chosen === "auto"
    ? { ids: [id], property: "light" }
    : { ids: [id], property: "light", value: chosen };

/** A name typed for building `id`: blank clears it, so it is numbered again. */
export const named = (id: Id, text: string): Settable =>
  text.trim() === ""
    ? { ids: [id], property: "name" }
    : { ids: [id], property: "name", value: text };

/** A mark ticked or not: not ticked clears it. */
export const marked = (id: Id, property: "open" | "pitchConfirmed", ticked: boolean): Settable =>
  ticked ? { ids: [id], property, value: true } : { ids: [id], property };
