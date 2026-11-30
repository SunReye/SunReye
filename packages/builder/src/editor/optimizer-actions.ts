// Optimizers from the menu (ADR 34, #969): on modules where the filter picks modules or optimizers,
// each of the document's optimizer types attaches the modules acted on, and their optimizers come
// off, their modules kept. Each is one undo step.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Hit, Id, Refused } from "@sunreye/scene";
import { pickedBy, type Picked } from "./filter.ts";
import type { Picks } from "./picks.ts";

/** Attaches the modules acted on to optimizers of type `id`. */
export type OptimizerAttach = `optimizer.attach.${number}`;

export type OptimizerAction = OptimizerAttach | "optimizer.detach";

export const isOptimizerAction = (action: string): action is OptimizerAction =>
  action.startsWith("optimizer.");

export const isOptimizerAttach = (action: string): action is OptimizerAttach =>
  action.startsWith("optimizer.attach.");

export interface Attaching {
  readonly engine: Pick<Engine, "apply" | "elements" | "read">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

/** Each optimizer of the scene and its modules. */
function optimizersOf(engine: Attaching["engine"]): ReadonlyMap<Id, readonly Id[]> {
  const ids = engine
    .elements()
    .filter(({ kind }) => kind === "optimizer")
    .map(({ id }) => id);

  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return new Map();

  return new Map(
    [...reading.derived].flatMap(([id, value]) =>
      value.kind === "optimizer" ? [[id, value.modules] as const] : [],
    ),
  );
}

/** The modules `picked` names: a module itself, an optimizer its own. */
function modulesIn(picked: readonly Picked[], optimizers: ReadonlyMap<Id, readonly Id[]>): Id[] {
  return picked.flatMap(({ id, kind }) => {
    if (kind === "module") return [id];

    return kind === "optimizer" ? [...(optimizers.get(id) ?? [])] : [];
  });
}

/** What a right click that struck `hit` offers, on a module or its optimizer's marker where the
 * filter picks either: each optimizer type of the document, and taking off the optimizers of the
 * modules it acts on, the selection where `hit` is in it, else what `hit` picks. */
export function optimizable(
  hit: Hit | undefined,
  { engine, picks }: Pick<Attaching, "engine" | "picks">,
): readonly { readonly action: OptimizerAction; readonly name?: string }[] {
  const struck = hit?.kind === "module" ? pickedBy(picks.filter, hit) : undefined;

  if (struck?.kind !== "module" && struck?.kind !== "optimizer") return [];

  const selected = picks.picked.some(({ id }) => id === struck.id) ? picks.picked : [struck];
  const optimizers = optimizersOf(engine);
  const modules = modulesIn(selected, optimizers);
  const under = [...optimizers.values()].some((each) => each.some((id) => modules.includes(id)));

  const types = picks.known.elements.flatMap(({ id, kind, name = "" }) =>
    kind === "optimizerType" ? [{ action: `optimizer.attach.${id}` as const, name }] : [],
  );

  return under ? [...types, { action: "optimizer.detach" }] : types;
}

/** Does `action` on the modules selected, as one undo step. */
export function optimized(action: OptimizerAction, { engine, picks, stepped }: Attaching): void {
  const optimizers = optimizersOf(engine);
  const modules = modulesIn(picks.picked, optimizers);

  if (modules.length === 0) return;

  if (isOptimizerAttach(action)) {
    const type = Number(action.slice(action.lastIndexOf(".") + 1));

    stepped(engine.apply({ op: "attach", ids: modules, type }));

    return;
  }

  const taken = [...optimizers].flatMap(([id, under]) =>
    under.some((module) => modules.includes(module)) ? [id] : [],
  );

  if (taken.length > 0) stepped(engine.apply({ op: "delete", ids: taken }));
}
