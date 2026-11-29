// Which cars the scene parks (#951, ADR 35 *Car places*): one on each car place whose loadpoint
// device reports a connected vehicle, where the engine stands it. Pure: no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine's answers, whose meshes are typed arrays. */
import type { Answer, CarPlace, Car, Id } from "@sunreye/scene";

/** The default body's paint where a place names none: Stealth Grey, quiet beside the energy
 * colours. */
export const PLAIN = "#232528";

export interface Parked {
  /** Its car place. */
  readonly id: Id;
  /** On the ground at the place's centre: x, y and z. */
  readonly at: readonly [number, number, number];
  /** Its turn about y from a nose along −z, radians, as three.js turns an object. */
  readonly heading: number;
  /** The place's length, which an uploaded body is scaled to. */
  readonly length: number;
  /** The default body's paint, `#rrggbb`. */
  readonly colour: string;
  /** An uploaded body's id, drawn in place of the default. */
  readonly body: string | undefined;
}

interface Stand {
  readonly place: CarPlace;
  readonly car: Car;
}

/** The car standing on `place`. */
function parked(id: Id, { place, car: { at, forward } }: Stand): Parked {
  return {
    id,
    at,
    // A turn of θ about y takes −z to (−sin θ, −cos θ).
    heading: Math.atan2(-forward[0], -forward[1]),
    length: place.length,
    colour: place.colour ?? PLAIN,
    body: place.body,
  };
}

/** The car places the engine's answers have read, by id. */
export class CarPlaces {
  readonly #stands = new Map<Id, Stand>();

  /** Learns the car places an answer read and forgets those it deleted. */
  learn({ changed, deleted }: Answer): void {
    for (const id of deleted) this.#stands.delete(id);

    for (const [id, value] of changed.derived) {
      if (value.kind === "carPlace") this.#stands.set(id, value);
      else this.#stands.delete(id);
    }
  }

  /** The cars parked while the devices `connected` report a vehicle, in the places' order. */
  parked(connected: ReadonlySet<number>): readonly Parked[] {
    return [...this.#stands]
      .toSorted(([a], [b]) => a - b)
      .flatMap(([id, stand]) =>
        stand.place.device !== undefined && connected.has(stand.place.device)
          ? [parked(id, stand)]
          : [],
      );
  }
}
