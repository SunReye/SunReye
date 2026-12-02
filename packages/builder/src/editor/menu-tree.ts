// The context menu as a tree (ADR 31 *The menu*, #1017): its rows in groups, what is added in
// submenus one level deep. The controller's menu stays flat; the shape is made here.
import type { Choice, Item } from "./menu.ts";

/** What a submenu holds: ready roofs, dormers, what is added on a wall, on a roof face and on the
 * ground, a device stood on the ground or hung on a wall, the drawing tools, and the optimizer or
 * micro-inverter type a module takes. */
export type SubId =
  | "roof"
  | "dormer"
  | "wall"
  | "onRoof"
  | "ground"
  | "device"
  | "deviceWall"
  | "draw"
  | "optimizer"
  | "microInverter"
  | "string";

export type Entry =
  | { readonly kind: "item"; readonly item: Item }
  | {
      readonly kind: "sub";
      readonly id: SubId;
      readonly items: readonly Item[];
      /** The ready roofs stand in two columns. */
      readonly columns: 1 | 2;
    };

const TRANSFORMS: ReadonlySet<Choice> = new Set(["move", "rotate", "resize", "editShape"]);

/** What an outer line of Roof from lines is. */
const MARKS: ReadonlySet<Choice> = new Set(["eave", "gable", "step"]);

const ENDING: readonly Choice[] = ["duplicate", "delete", "clearFace"];

/** The submenu each row that stands in one by name stands in. */
const SUB_OF = new Map<string, SubId>([
  ...["add.window", "add.frenchWindow", "add.frontDoor", "add.garageDoor", "add.balcony"].map(
    (action): [string, SubId] => [action, "wall"],
  ),
  ...["add.roofChimney", "add.roofWindow", "add.rackField"].map((action): [string, SubId] => [
    action,
    "onRoof",
  ]),
  ...[
    "add.box",
    "add.cylinder",
    "add.broadleaf",
    "add.conifer",
    "add.hedge",
    "add.groundSurface",
    "add.fence",
    "add.carPlace",
    "add.groundRackField",
  ].map((action): [string, SubId] => [action, "ground"]),
  ...["line", "rectangle", "roofFromLines", "fence"].map((action): [string, SubId] => [
    action,
    "draw",
  ]),
]);

/** The submenu a row stands in by the start of its action. */
const PREFIXES: readonly (readonly [string, SubId])[] = [
  ["roof.", "roof"],
  ["dormer.", "dormer"],
  ["string.", "string"],
  ["optimizer.", "optimizer"],
  ["microInverter.", "microInverter"],
];

/** The submenu `action` stands in; none for a row of its own. */
function subOf(action: Choice, wall: boolean): SubId | undefined {
  const named = SUB_OF.get(action) ?? PREFIXES.find(([start]) => action.startsWith(start))?.[1];

  if (named !== undefined) return named;

  // A device with a place offered: `add.<kind>.<device>`; "add.equipment" is its absence.
  if (action.startsWith("add.") && action !== "add.equipment")
    return wall ? "deviceWall" : "device";

  return undefined;
}

/** The order of the groups: a roof face's view, transforms, the marks of a line, own actions, submenus of what is added, the drawing tools,
 * the view, and Duplicate and Delete. */
const ORDER = ["face", "transform", "marks", "own", "adds", "draw", "view", "ending"] as const;

type Slot = (typeof ORDER)[number];

function slotOf(action: Choice, sub: SubId | undefined): Slot {
  if (TRANSFORMS.has(action)) return "transform";

  if (ENDING.includes(action)) return "ending";

  if (MARKS.has(action)) return "marks";

  if (sub === "draw") return "draw";

  if (action === "roofView") return "face";

  if (action === "alignView") return "view";

  return sub !== undefined || action === "add.equipment" ? "adds" : "own";
}

/** Whether `items` add to a wall: a device is then hung there, not stood on the ground. */
export const hasWall = (items: readonly Item[]): boolean =>
  items.some(({ action }) => SUB_OF.get(action) === "wall");

/** Duplicate before Delete, whatever order they came in. */
function ended(entries: readonly Entry[]): Entry[] {
  const ordered: Entry[] = [];

  for (const action of ENDING)
    for (const entry of entries)
      if (entry.kind === "item" && entry.item.action === action) ordered.push(entry);

  return ordered;
}

/** The groups as the rows fall in them, and the rows each submenu holds so far. */
class Groups {
  readonly #slots = new Map<Slot, Entry[]>(ORDER.map((slot) => [slot, []]));
  readonly #subs = new Map<SubId, Item[]>();

  /** Puts `item` in its group: a row of its own, or a row of the submenu it stands in. */
  place(item: Item, wall: boolean): void {
    const sub = subOf(item.action, wall);
    const slot = this.#slots.get(slotOf(item.action, sub));

    if (sub === undefined) {
      slot?.push({ kind: "item", item });

      return;
    }

    const held = this.#subs.get(sub);

    if (held === undefined) {
      const first = [item];

      this.#subs.set(sub, first);
      slot?.push({ kind: "sub", id: sub, items: first, columns: sub === "roof" ? 2 : 1 });
    } else held.push(item);
  }

  /** The groups in their order, an empty one left out. */
  entries(): readonly (readonly Entry[])[] {
    const groups: (readonly Entry[])[] = [];

    for (const slot of ORDER) {
      const group = this.#slots.get(slot) ?? [];

      if (group.length > 0) groups.push(slot === "ending" ? ended(group) : group);
    }

    return groups;
  }
}

/** `items` as the menu shows them: groups of entries, an empty group left out. */
export function treeOf(items: readonly Item[]): readonly (readonly Entry[])[] {
  const wall = hasWall(items);
  const groups = new Groups();

  for (const item of items) groups.place(item, wall);

  return groups.entries();
}
