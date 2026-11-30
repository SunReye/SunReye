// Parts of the shell read for the selection (#957, #960): the roof a selected face keeps free,
// the library's module types the document lacks, and the strings one selected module may join.
import type { Datasheet, Element, Engine, Id, Triangle } from "@sunreye/scene";
import type { Row } from "./listing.ts";
import type { Inspected } from "./picking.ts";
import type { Unkept } from "./session.ts";
import { facesOf, type FaceCount } from "./strings.ts";

export type { FaceCount };

export { Measuring, type Measured } from "./measures.ts";

/** The roof the one roof face `inspected` keeps free; none for anything else. */
export function keptOf(
  engine: Pick<Engine, "keptFree">,
  inspected: readonly Inspected[],
): readonly Triangle[] | undefined {
  const [one, ...more] = inspected;

  if (one?.kind !== "face" || more.length > 0) return undefined;

  const kept = engine.keptFree(one.id);

  return "refused" in kept ? undefined : kept;
}

/** What of `library` `listed` names no module type of, the first of each name. */
export const offered = (
  library: readonly Datasheet[],
  listed: readonly Row[],
): readonly Datasheet[] =>
  library.filter(
    ({ name }, at) =>
      library.findIndex((other) => other.name === name) === at &&
      !listed.some((row) => row.kind === "moduleType" && row.label === name),
  );

/** One selected module's string and the strings it may join (ADR 35 *Modules*). */
export interface Restring {
  /** The string it is wired into; none in none. */
  readonly string?: Id;
  /** The strings of no module type or of its, in id order. */
  readonly strings: readonly { readonly id: Id; readonly name: string }[];
}

/** What the one module `inspected` may be wired into, among the strings of `elements`; none
 * for anything else. */
export function restringOf(
  engine: Pick<Engine, "read">,
  inspected: readonly Inspected[],
  elements: readonly Element[],
): Restring | undefined {
  const [one, ...more] = inspected;
  const module = one?.values;

  if (module?.kind !== "module" || more.length > 0) return undefined;

  const strings = elements.flatMap(({ id, kind }) => (kind === "string" ? [id] : []));
  const reading = engine.read([module.field, ...strings]);

  if ("refused" in reading) return undefined;

  const field = reading.derived.get(module.field);
  const type = field?.kind === "moduleField" ? field.moduleType : undefined;

  const joined = strings.flatMap((id) => {
    const string = reading.derived.get(id);

    // A string of no type takes any; one typed or wired takes its own type alone (ADR 35).
    const joins =
      string?.kind === "string" && (string.moduleType === undefined || string.moduleType === type);

    return joins ? [{ id, name: string.name }] : [];
  });

  return { strings: joined, ...(module.string !== undefined && { string: module.string }) };
}

/** The roof faces of the modules a refused Save named, each with how many, as `misplaced`;
 * nothing where it named none. */
export const misplacedOf = (
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  unkept: Unkept | undefined,
): { readonly misplaced?: readonly FaceCount[] } =>
  unkept?.modules === undefined ? {} : { misplaced: facesOf(engine, elements, unkept.modules) };
