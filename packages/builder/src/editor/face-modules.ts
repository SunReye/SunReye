// A roof face's modules (ADR 31, ADR 35, #958): Fill face fills its free roof by the rules the
// editor holds, and Clear face deletes its fields, each one undo step, from the face's menu where
// the filter picks modules, or for the one face selected from the inspector.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type {
  Answer,
  Engine,
  FillRules,
  Hit,
  Id,
  Orientation,
  RailingSide,
  Refused,
} from "@sunreye/scene";
import type { Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";
import { readKinds } from "./read-kinds.ts";

const ACTIONS = ["fillFace", "clearFace"] as const;

export type FaceModuling = (typeof ACTIONS)[number];

export const isFaceModuling = (action: string): action is FaceModuling =>
  ACTIONS.some((one) => one === action);

export interface Fills {
  readonly engine: Pick<Engine, "apply" | "elements" | "read">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

/** What the editor lays new modules by (ADR 31, ADR 35, #910): the orientation a roof face without
 * a field takes, and Fill face's gap, centring and keep-out margin. The operations' parameters,
 * never stored: a field stores no fill rule (ADR 34). */
export interface Laying {
  readonly orientation: Orientation;
  /** Metres between two modules, at least 2 cm. */
  readonly gap: number;
  readonly alignment: NonNullable<FillRules["alignment"]>;
  /** Metres kept free round what lies or stands on the face. */
  readonly keepOut: number;
}

/** The least gap between two modules, in metres. */
const GAP = 0.02;

/** The builder's own: portrait, 2 cm apart, from the lower left, no margin. */
export const LAYING: Laying = {
  orientation: "portrait",
  gap: GAP,
  alignment: "lowerLeft",
  keepOut: 0,
};

/** `metres` to the whole centimetre. */
const centimetred = (metres: number): number => Math.round(metres * 100) / 100;

/** `laying` with what `entered` changes, each length to the whole centimetre: a gap under 2 cm is
 * 2 cm; a number that is none, or a margin under zero, is not taken. */
export function laidBy(laying: Laying, entered: Partial<Laying>): Laying {
  const { gap, keepOut } = entered;
  const numbers = [gap, keepOut].filter((value) => value !== undefined);

  if (numbers.some((value) => !Number.isFinite(value)) || (keepOut ?? 0) < 0) return laying;

  return {
    ...laying,
    ...entered,
    ...(gap !== undefined && { gap: Math.max(centimetred(gap), GAP) }),
    ...(keepOut !== undefined && { keepOut: centimetred(keepOut) }),
  };
}

/** What Fill face and Clear face act on: a roof face, or with `side` the railing side of the
 * balcony `face` (ADR 35). */
export interface Target {
  readonly face: Id;
  readonly side?: RailingSide;
}

/** The orientation a step names for `face`, or its railing `side`: `laying`'s where it has no
 * field, else none, so its field's holds. */
export const orientationOn = (
  engine: Pick<Engine, "elements" | "read">,
  face: Id,
  laying: Laying,
  side?: RailingSide,
): Orientation | undefined =>
  fieldsOn(engine, face, side).length === 0 ? laying.orientation : undefined;

/** The module fields lying on roof face `face`, or on the railing `side` of the balcony `face`,
 * by id. */
export function fieldsOn(
  engine: Pick<Engine, "elements" | "read">,
  face: Id,
  side?: RailingSide,
): readonly Id[] {
  const fields = engine
    .elements()
    .filter(({ kind }) => kind === "moduleField")
    .map(({ id }) => id);

  const reading = fields.length === 0 ? undefined : engine.read(fields);

  if (reading === undefined || "refused" in reading) return [];

  return fields.filter((id) => {
    const value = reading.derived.get(id);

    if (value?.kind !== "moduleField") return false;

    const { carrier } = value;

    return side === undefined
      ? carrier.kind === "roofFace" && carrier.face === face
      : carrier.kind === "balconyRailing" && carrier.balcony === face && carrier.side === side;
  });
}

/** What a right click that struck `hit` offers: Fill face, and Clear face where the face holds
 * modules, on a roof face or a balcony's railing side where the filter picks modules there. */
export function faceModulable(
  hit: Hit | undefined,
  { engine, picks }: Fills,
): readonly { action: FaceModuling }[] {
  const { pickable } = picks.filter;
  const railing = hit?.kind === "balcony" && pickable.includes("railing") ? hit.side : undefined;

  if (hit === undefined || !pickable.includes("module")) return [];

  if (hit.kind !== "face" && railing === undefined) return [];

  return fieldsOn(engine, hit.id, railing).length > 0
    ? [{ action: "fillFace" }, { action: "clearFace" }]
    : [{ action: "fillFace" }];
}

/** The one face or railing side selected where the filter picks modules; none otherwise. */
function selectedTarget({ picks }: Pick<Fills, "picks">): Target | undefined {
  const [one, ...more] = picks.shown.inspected;

  if (!picks.filter.pickable.includes("module") || more.length > 0) return undefined;

  if (one?.kind === "face") return { face: one.id };

  return one?.kind === "railing" && one.side !== undefined
    ? { face: one.id, side: one.side }
    : undefined;
}

/** What is acted on: where a `menu`'s right click struck, a roof face, else the one face or
 * railing side selected where the filter picks modules. */
export function faceActedOn(
  menu: Menu | undefined,
  fills: Pick<Fills, "picks">,
): Target | undefined {
  const spot = fills.picks.shown.faceSpot;

  return menu !== undefined && spot !== undefined ? { face: spot.face } : selectedTarget(fills);
}

/** Fills the face or railing side acted on by `laying`, or clears it, as one undo step. */
export function faceModuled(
  action: FaceModuling,
  menu: Menu | undefined,
  fills: Fills,
  laying: Laying,
): void {
  const target = faceActedOn(menu, fills);

  if (target === undefined) return;

  const { face, side } = target;
  const fields = fieldsOn(fills.engine, face, side);

  if (action === "clearFace" && fields.length === 0) return;

  const { orientation, gap, alignment, keepOut } = laying;
  const rules = { gap, alignment, keepOut };

  fills.stepped(
    fills.engine.apply(
      action === "clearFace"
        ? { op: "delete", ids: fields }
        : {
            op: "fillFace",
            face,
            ...(side !== undefined && { side }),
            rules,
            ...(fields.length === 0 && { orientation }),
          },
    ),
  );
}

/** The modules and rack fields that need a new place, by id, as `Engine::unplaced` names them: a
 * Save of them is refused (ADR 34, ADR 35 *Racks*). A rack field is named, not its modules. */
export function unplacedOf(engine: Pick<Engine, "elements" | "read">): readonly Id[] {
  const read = readKinds(engine, engine.elements(), ["module", "rackField"]);
  const racks = new Set(read.flatMap(([id, { kind }]) => (kind === "rackField" ? [id] : [])));

  return read.flatMap(([id, value]) =>
    value.needsNewPlace && !(value.kind === "module" && racks.has(value.field)) ? [id] : [],
  );
}
