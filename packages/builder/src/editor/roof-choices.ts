// The roof chooser's roofs (ADR 35 *The roof chooser*, #1035): the five a building is given by a
// word and a picture, and the other ready roofs behind "Weitere Dachformen".
import type { ReadyRoof } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";

/** The roofs with a picture, in the chooser's order. */
export const CHOICES = [
  "satteldach",
  "walmdach",
  "pultdach",
  "flachdach",
  "zeltdach",
] as const satisfies readonly ReadyRoof[];

/** The other ready roofs, in the order the engine lists them. */
export const OTHERS = [
  "mansarddach",
  "mansardwalmdach",
  "tonnendach",
  "versetztesPultdach",
  "sheddach",
  "schmetterlingsdach",
  "schleppdach",
  "flachdachMitAttika",
  "krueppelwalmdach",
] as const satisfies readonly ReadyRoof[];

/** What each ready roof is called. */
export const ROOF_WORDS = {
  satteldach: m.editor_roof_satteldach,
  walmdach: m.editor_roof_walmdach,
  pultdach: m.editor_roof_pultdach,
  flachdach: m.editor_roof_flachdach,
  zeltdach: m.editor_roof_zeltdach,
  mansarddach: m.editor_roof_mansarddach,
  mansardwalmdach: m.editor_roof_mansardwalmdach,
  tonnendach: m.editor_roof_tonnendach,
  versetztesPultdach: m.editor_roof_versetztes_pultdach,
  sheddach: m.editor_roof_sheddach,
  schmetterlingsdach: m.editor_roof_schmetterlingsdach,
  schleppdach: m.editor_roof_schleppdach,
  flachdachMitAttika: m.editor_roof_flachdach_mit_attika,
  krueppelwalmdach: m.editor_roof_krueppelwalmdach,
} satisfies Record<ReadyRoof, () => string>;

/** What each pictured roof draws over its outline, seen from above, in a 34 by 24 frame: its
 * ridges, hips and, for a Pultdach, the fall. */
export const PICTURES = {
  satteldach: "M3 12h28",
  walmdach: "M12 12h10M3 3l9 9M3 21l9-9M31 3l-9 9M31 21l-9-9",
  pultdach: "M17 17V7M14 10l3-3 3 3",
  flachdach: "",
  zeltdach: "M3 3l28 18M31 3L3 21",
} as const satisfies Record<(typeof CHOICES)[number], string>;

/** The roofs whose ridge turned looks the same as it was: no ridge, or one the generator lays on
 * the longer side whichever way it is asked. */
const RIDGELESS: ReadonlySet<ReadyRoof> = new Set([
  "flachdach",
  "zeltdach",
  "walmdach",
  "mansardwalmdach",
  "flachdachMitAttika",
]);

/** Whether turning `roof`'s ridge changes it. */
export const turns = (roof: ReadyRoof): boolean => !RIDGELESS.has(roof);
