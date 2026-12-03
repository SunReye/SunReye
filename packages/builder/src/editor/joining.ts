// Gebäude zeichnen against a house (ADR 31 *Against a building*, #1036): the answers to "Zum Haus
// hinzufügen?" and what joining selects.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Id } from "@sunreye/scene";
import type { Picked } from "./filter.ts";

/** A part of the house, or a building of its own. */
export type Joining = "join" | "standAlone";

export const isJoining = (action: string): action is Joining =>
  action === "join" || action === "standAlone";

/** What joining building `building` made: the new part, then the building. */
export function joinedBy({ created, changed }: Answer, building: Id): readonly Picked[] {
  const part = created.find((id) => changed.derived.get(id)?.kind === "part");

  return [
    ...(part === undefined ? [] : [{ id: part, kind: "part" } as const]),
    { id: building, kind: "building" },
  ];
}
