// The roof item kinds (ADR 35 *Roof items*) and what each takes. The engine decides which edits a
// kind takes; this table says so ahead, for menus, grips and copies, and its test holds it to the
// engine; `picked` is the kind a filter lets pick it as. A new roof kind is a row here.
import type { Derived } from "@sunreye/scene";
import type { Kind } from "./filter.ts";

export const ROOF_KINDS = {
  roofChimney: {
    moves: true,
    turns: true,
    sizes: true,
    copies: true,
    added: true,
    picked: "roofItem",
  },
  roofWindow: {
    moves: true,
    turns: true,
    sizes: true,
    copies: true,
    added: true,
    picked: "roofWindow",
  },
  /** Neither moved, turned, sized nor copied, and added by the engine only. */
  existingPv: {
    moves: false,
    turns: false,
    sizes: false,
    copies: false,
    added: false,
    picked: "existingPv",
  },
  /** Moved, turned and sized, never copied, and added on a level face's menu in Module (ADR 35
   * *Racks*). */
  rackField: {
    moves: true,
    turns: true,
    sizes: true,
    copies: false,
    added: false,
    picked: "rackField",
  },
} as const;

export type RoofKind = keyof typeof ROOF_KINDS;

/** The roof kinds whose items are sized, and have handles of their own. */
export type SizedRoofKind = {
  [K in RoofKind]: (typeof ROOF_KINDS)[K]["sizes"] extends true ? K : never;
}[RoofKind];

/** What the engine reads of a roof item, of any kind or of a sized one. */
export type RoofValue = Extract<Derived, { readonly kind: RoofKind }>;

export type SizedRoofValue = Extract<Derived, { readonly kind: SizedRoofKind }>;

export const isRoofKind = (kind: string | undefined): kind is RoofKind =>
  kind !== undefined && Object.hasOwn(ROOF_KINDS, kind);

/** Every roof kind, in the table's order. */
export const ROOF_KIND_LIST: readonly RoofKind[] = Object.keys(ROOF_KINDS).filter((kind) =>
  isRoofKind(kind),
);

/** The kind a filter lets pick a roof item of `kind` as: a chimney is a roof item, a window its own. */
export const pickedAs = (kind: RoofKind): Kind => ROOF_KINDS[kind].picked;

/** Whether `value` is a roof item's. */
export const isRoofItem = (value: Derived | undefined): value is RoofValue =>
  isRoofKind(value?.kind);

/** Whether `value` is the roof item's of a kind that is sized. */
export const isSizedRoofItem = (value: Derived | undefined): value is SizedRoofValue =>
  isRoofItem(value) && ROOF_KINDS[value.kind].sizes;

/** Whether `kind` is a roof kind that takes no edit: nothing stands over its items. */
export const unedited = (kind: string | undefined): boolean =>
  isRoofKind(kind) && !ROOF_KINDS[kind].moves && !ROOF_KINDS[kind].turns && !ROOF_KINDS[kind].sizes;
