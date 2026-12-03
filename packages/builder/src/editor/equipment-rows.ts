// The Equipment level's rows (ADR 34, #977): each equipment object by its role, its device's name,
// which the host hands over, as its fact (#1041); the grid object, which names none, by its role
// alone (#983).
import type { Element, EquipmentKind } from "@sunreye/scene";
import type { PlantDevice } from "./equipment-adding.ts";
import { EQUIPMENT_KINDS } from "./filter.ts";
import type { Kind } from "./filter.ts";
import type { Unwell } from "./known.ts";
import type { Row, RowName } from "./listing.ts";

export type { PlantDevice };

const isEquipped = (kind: string): kind is EquipmentKind =>
  EQUIPMENT_KINDS.some((equipment) => equipment === kind);

/** The equipment objects in `elements`, each by its kind, its device's name among `plant` its fact, numbered among
 * its kind's, and marked where `unwell` says it needs a new place or its device is gone. */
export function equipped(
  elements: readonly Element[],
  pickable: readonly Kind[],
  plant: readonly PlantDevice[],
  { flagged, gone }: Unwell,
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
        ...(label !== undefined && { fact: { text: label } }),
        ...(flagged.includes(id) && { needsNewPlace: true as const }),
        ...(gone.includes(id) && { deviceGone: true as const }),
      },
    ];
  });
}
