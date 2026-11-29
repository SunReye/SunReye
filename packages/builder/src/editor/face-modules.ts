// A roof face's modules (ADR 31, ADR 35, #958): Fill face fills its free roof by the builder's own
// rules, and Clear face deletes its fields, each one undo step, from the face's menu where the
// filter picks modules, or for the one face selected from the inspector.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Hit, Id, Refused } from "@sunreye/scene";
import type { Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";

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

/** The module fields lying on roof face `face`, by id. */
export function fieldsOn(engine: Pick<Engine, "elements" | "read">, face: Id): readonly Id[] {
  const fields = engine
    .elements()
    .filter(({ kind }) => kind === "moduleField")
    .map(({ id }) => id);

  const reading = fields.length === 0 ? undefined : engine.read(fields);

  if (reading === undefined || "refused" in reading) return [];

  return fields.filter((id) => {
    const value = reading.derived.get(id);

    return value?.kind === "moduleField" && value.carrier.face === face;
  });
}

/** What a right click that struck `hit` offers: Fill face, and Clear face where the face holds
 * modules, on a roof face where the filter picks modules. */
export function faceModulable(
  hit: Hit | undefined,
  { engine, picks }: Fills,
): readonly { action: FaceModuling }[] {
  if (hit?.kind !== "face" || !picks.filter.pickable.includes("module")) return [];

  return fieldsOn(engine, hit.id).length > 0
    ? [{ action: "fillFace" }, { action: "clearFace" }]
    : [{ action: "fillFace" }];
}

/** The face acted on: the one a `menu`'s right click struck, else the one face selected where
 * the filter picks modules. */
export function faceActedOn(
  menu: Menu | undefined,
  { picks }: Pick<Fills, "picks">,
): Id | undefined {
  if (menu !== undefined) return picks.shown.faceSpot?.face;

  const [one, ...more] = picks.shown.inspected;

  return picks.filter.pickable.includes("module") && more.length === 0 && one?.kind === "face"
    ? one.id
    : undefined;
}

/** Fills or clears the face acted on, as one undo step. */
export function faceModuled(action: FaceModuling, menu: Menu | undefined, fills: Fills): void {
  const face = faceActedOn(menu, fills);

  if (face === undefined) return;

  const fields = fieldsOn(fills.engine, face);

  if (action === "clearFace" && fields.length === 0) return;

  fills.stepped(
    fills.engine.apply(
      action === "fillFace" ? { op: "fillFace", face } : { op: "delete", ids: fields },
    ),
  );
}

/** The modules that need a new place, by id: a Save of them is refused (ADR 34). */
export function unplacedOf(engine: Pick<Engine, "elements" | "read">): readonly Id[] {
  const modules = engine
    .elements()
    .filter(({ kind }) => kind === "module")
    .map(({ id }) => id);

  const reading = modules.length === 0 ? undefined : engine.read(modules);

  if (reading === undefined || "refused" in reading) return [];

  return modules.filter((id) => {
    const value = reading.derived.get(id);

    return value?.kind === "module" && value.needsNewPlace;
  });
}
