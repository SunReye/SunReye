// The Equipment level's rows (ADR 34, #977): each equipment object by its device's name, which the
// host hands over; a kind joins by `EQUIPPED`.
import type { Element } from "@sunreye/scene";
import type { PlantDevice } from "./equipment-adding.ts";
import type { Kind } from "./filter.ts";
import type { Row, RowName } from "./listing.ts";

export type { PlantDevice };

/** The kinds of equipment object a level lists. */
export type Equipped = "inverter";

export const EQUIPPED = new Set<string>(["inverter"] satisfies Equipped[]);

const isEquipped = (kind: string): kind is Equipped => EQUIPPED.has(kind);

/** The equipment objects in `elements`, each by its device's name among `plant`, numbered among
 * its kind's. */
export function equipped(
  elements: readonly Element[],
  pickable: readonly Kind[],
  plant: readonly PlantDevice[],
  next: (name: RowName) => number,
): readonly Row[] {
  return elements.flatMap(({ id, kind, device }): Row[] => {
    if (!isEquipped(kind)) return [];

    const label = plant.find((one) => one.id === device)?.name;

    return [
      {
        id,
        kind,
        name: kind,
        number: next(kind),
        depth: 0,
        pickable: pickable.includes(kind),
        ...(label !== undefined && { label }),
      },
    ];
  });
}
