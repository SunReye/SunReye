// Line's tests (#926): what the engine was asked to run, and where snap candidates were asked.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import type { Operation, Reach } from "@sunreye/scene";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";

/** The operations the engine was asked to run, in order: reads left out. */
export const applied = (calls: readonly Call[]): Operation[] =>
  calls.flatMap((call) => (call.name === "apply" ? [call.args[0]] : []));

/** The calls that edit, with what they were made with. */
export const edits = (calls: readonly Call[]): (readonly [Operation])[] =>
  applied(calls).map((operation) => [operation]);

/** The points the `nth` line drawn was drawn through. */
export function pointsOf(
  calls: readonly Call[],
  nth: number,
): readonly (readonly [number, number])[] {
  const operation = applied(calls)[nth];

  return operation?.op === "drawLine" ? operation.points : [];
}

/** The last place snap candidates were asked for. */
export const lastNearby = (calls: readonly Call[]): Reach | undefined =>
  calls.flatMap((call) => (call.name === "nearby" ? [call.args[0]] : [])).at(-1);

/** The names of the calls that edit: reads, picks and snap candidates left out. */
export const writes = (calls: readonly Call[]): string[] =>
  calls.flatMap(({ name }) =>
    name === "read" || name === "pick" || name === "nearby" ? [] : [name],
  );
