// The inspector's rows of numbers for one selected element (ADR 31 *The inspector's numbers*,
// #941): what each shows, in which group, and which a value can be typed into.
import { m } from "../paraglide/messages.js";
import type { Sizing } from "./adding.ts";
import type { Measure, Measured } from "./measures.ts";
import { groundSizes, isGround, type GroundValue } from "./ground-handles.ts";
import type { GroundSizing } from "./obstacle-handles.ts";
import type { Inspected } from "./picking.ts";
import { ROOF_KIND_LIST } from "./roof-kinds.ts";

/** A quarter turn, in degrees clockwise seen from above (ADR 31 *Rotation*). */
export const QUARTER = { left: -90, right: 90 } as const;

export type Field = Typed | Measure | Sizing | GroundSizing;

/** The numbers typed that no handle sizes: a part's eave height, a face's pitch and setback, a
 * generated roof's pitch, a rack field's tilt and spacing. */
export type Typed = "eaveHeight" | "pitch" | "roofPitch" | "setback" | "tilt" | "spacing";

/** One row: a number shown with `digits` decimals, typed into where it has a field. */
export interface Shown {
  readonly label: string;
  /** Said in place of the number: "gemischt" where the faces share no pitch. */
  readonly text?: string;
  readonly field?: Field;
  readonly value: number;
  readonly digits: number;
  readonly unit: string;
}

export interface Group {
  readonly title: string;
  readonly rows: readonly Shown[];
  /** A turn to make follows the rows: two quarter turns and an exact angle. */
  readonly turn?: true;
}

const metres = (label: string, value: number, field?: Field): Shown => ({
  label,
  value,
  digits: 2,
  unit: "m",
  ...(field !== undefined && { field }),
});

/** The pitch its roof faces share; "mixed" where they differ. Typed where a ready roof's
 * generator made them and they share one: Resize's `roofPitch` makes the roof again. */
const pitchOf = (pitch: number | "mixed", generated: boolean): Shown => ({
  label: m.editor_roof_pitch(),
  value: pitch === "mixed" ? 0 : pitch,
  digits: 1,
  unit: "°",
  ...(pitch === "mixed" && { text: m.editor_mixed() }),
  ...(pitch !== "mixed" && generated && { field: "roofPitch" as const }),
});

/** A building's or part's length and width. */
const spanOf = (measured: Measured | undefined): Shown[] => [
  ...(measured?.length === undefined
    ? []
    : [metres(m.editor_field_length(), measured.length, "length")]),
  ...(measured?.width === undefined
    ? []
    : [metres(m.editor_field_width(), measured.width, "width")]),
];

/** A part's eave and ridge heights. */
const heightsOf = (values: Inspected["values"]): Shown[] =>
  values?.kind === "part"
    ? [
        metres(m.editor_eave_height(), values.eaveHeight, "eaveHeight"),
        metres(m.editor_ridge_height(), values.ridgeHeight),
      ]
    : [];

/** A building's eave height its parts share, typed where a ready roof made it, as its pitch. */
const eavesOf = (eaves: number | undefined, generated: boolean): Shown[] =>
  eaves === undefined
    ? []
    : [metres(m.editor_eave_height(), eaves, ...(generated ? (["eaves"] as const) : []))];

/** A building's or part's length and width, its eave and ridge heights and its pitch. */
function sizeOf({ values, roofing }: Inspected, measured: Measured | undefined): Shown[] {
  return [
    ...spanOf(measured),
    ...heightsOf(values),
    ...eavesOf(measured?.eaves, roofing?.roof !== undefined),
    ...(measured?.pitch === undefined
      ? []
      : [pitchOf(measured.pitch, roofing?.roof !== undefined)]),
  ];
}

/** Where a building or part stands. */
const placeOf = ({ east, south }: Measured): Shown[] => [
  { label: m.editor_field_east(), field: "east", value: east, digits: 2, unit: "m" },
  { label: m.editor_field_south(), field: "south", value: south, digits: 2, unit: "m" },
];

/** An opening's width, height and sill, each typed as Resize sizes it. */
const openingOf = (values: Extract<Inspected["values"], { kind: "opening" }>): Group => ({
  title: m.editor_size(),
  rows: [
    metres(m.editor_field_width(), values.width, "openingWidth"),
    metres(m.editor_field_tall(), values.height, "openingHeight"),
    metres(m.editor_field_sill(), values.sill, "sill"),
  ],
});

/** A roof chimney's width, depth and height, each typed as Resize sizes it. */
const chimneyOf = (values: Extract<Inspected["values"], { kind: "roofChimney" }>): Group => ({
  title: m.editor_size(),
  rows: [
    metres(m.editor_field_width(), values.width, "chimneyWidth"),
    metres(m.editor_field_depth(), values.depth, "chimneyDepth"),
    metres(m.editor_field_tall(), values.height, "chimneyHeight"),
  ],
});

/** A roof window's width and length, each typed as Resize sizes it. */
const windowOf = (values: Extract<Inspected["values"], { kind: "roofWindow" }>): Group => ({
  title: m.editor_size(),
  rows: [
    metres(m.editor_field_width(), values.width, "windowWidth"),
    metres(m.editor_field_length(), values.length, "windowLength"),
  ],
});

/** Existing PV's width and length, read only: nothing resizes it. */
const fieldOf = (values: Extract<Inspected["values"], { kind: "existingPv" }>): Group => ({
  title: m.editor_size(),
  rows: [
    metres(m.editor_field_width(), values.width),
    metres(m.editor_field_length(), values.length),
  ],
});

/** A rack field's width and length, each typed as Resize sizes it, and its modules' tilt and its
 * rows' spacing, each set as its recipe. */
const rackOf = (values: Extract<Inspected["values"], { kind: "rackField" }>): Group => ({
  title: m.editor_size(),
  rows: [
    metres(m.editor_field_width(), values.width, "rackWidth"),
    metres(m.editor_field_length(), values.length, "rackLength"),
    { label: m.editor_field_tilt(), field: "tilt", value: values.tilt, digits: 1, unit: "°" },
    metres(m.editor_field_spacing(), values.spacing, "spacing"),
  ],
});

/** The kinds of item that need a new place where their place is gone or breaks their rule. */
const PLACED = new Set<string>(["opening", "balcony", "equipment", ...ROOF_KIND_LIST]);

/** Whether `values` are an item's that needs a new place. */
const placeless = ({ values }: Inspected): boolean =>
  values !== undefined &&
  PLACED.has(values.kind) &&
  "needsNewPlace" in values &&
  values.needsNewPlace;

/** A balcony's width, depth, floor and railing, each typed as Resize sizes it. */
const balconyOf = (values: Extract<Inspected["values"], { kind: "balcony" }>): Group => ({
  title: m.editor_size(),
  rows: [
    metres(m.editor_field_width(), values.width, "balconyWidth"),
    metres(m.editor_field_depth(), values.depth, "depth"),
    metres(m.editor_field_floor(), values.floor, "floor"),
    metres(m.editor_field_railing(), values.railing, "railing"),
  ],
});

/** What each obstacle's size is called. */
const GROUND_LABELS = {
  groundWidth: m.editor_field_width,
  groundDepth: m.editor_field_depth,
  groundLength: m.editor_field_length,
  groundHeight: m.editor_field_tall,
  groundRadius: m.editor_field_radius,
} satisfies Record<GroundSizing, () => string>;

/** What stands on the ground's sizes, each typed as Resize sizes it. */
const groundOf = (values: GroundValue): readonly Shown[] =>
  groundSizes(values).map(([field, value]) => metres(GROUND_LABELS[field](), value, field));

/** The size rows of `one`: what stands on the ground's own, a building's or part's measured. */
const rowsOf = (one: Inspected, own: Measured | undefined): readonly Shown[] =>
  isGround(one.values) ? groundOf(one.values) : sizeOf(one, own);

/** What is to be known of `inspected` beside their numbers: that an item needs a new place. */
export const notesOf = (inspected: readonly Inspected[]): readonly string[] =>
  inspected.some((one) => placeless(one)) ? [m.editor_needs_new_place()] : [];

/** A roof face's pitch and setback to type, and its areas. */
const faceOf = (values: Extract<Inspected["values"], { kind: "face" }>): Group => ({
  title: m.editor_roof(),
  rows: [
    { label: m.editor_pitch(), field: "pitch", value: values.pitch, digits: 1, unit: "°" },
    { label: m.editor_area(), value: values.area, digits: 1, unit: "m²" },
    { label: m.editor_module_area(), value: values.moduleArea, digits: 1, unit: "m²" },
    metres(m.editor_setback(), values.setback, "setback"),
  ],
});

/** The one group of what has numbers of its own, an opening, a balcony or a roof face; none for
 * a building or a part, which are measured. */
function ownOf(values: Inspected["values"]): Group | undefined {
  if (values === undefined) return undefined;

  if (values.kind === "opening") return openingOf(values);

  if (values.kind === "balcony") return balconyOf(values);

  return values.kind === "face" ? faceOf(values) : roofItemOf(values);
}

/** The one group of a roof item's numbers: a chimney's, a window's, existing PV's or a rack
 * field's. */
function roofItemOf(values: NonNullable<Inspected["values"]>): Group | undefined {
  if (values.kind === "roofChimney") return chimneyOf(values);

  if (values.kind === "roofWindow") return windowOf(values);

  if (values.kind === "rackField") return rackOf(values);

  return values.kind === "existingPv" ? fieldOf(values) : undefined;
}

/** The groups of rows `one` shows, with `measured` where it measures it. */
export function groupsOf(one: Inspected, measured?: Measured): readonly Group[] {
  const group = ownOf(one.values);

  if (group !== undefined) return [group];

  const own = measured?.id === one.id ? measured : undefined;
  const size = rowsOf(one, own);

  return [
    ...(size.length > 0 ? [{ title: m.editor_size(), rows: size }] : []),
    ...(own === undefined
      ? []
      : [{ title: m.editor_place(), rows: placeOf(own), turn: true as const }]),
  ];
}
