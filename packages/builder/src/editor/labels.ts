// The label layer's places (#908 *Labels*, ADR 32 *Labels*, #942): a label for each selected
// object on every canvas, and the places its row is laid from, held until the object, or the box
// round the labelled objects, has moved more than about 16 px on screen. The rows themselves are
// laid by the canvas, which knows the labels' sizes (`label-rows.ts`).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays, and the held places change in place. */
import type { Derived, Id, Reading } from "@sunreye/scene";
import { pixelOf, type Camera, type Canvas, type Pixel } from "./camera.ts";
import type { Seen } from "./cameras.ts";
import type { Kind, Picked } from "./filter.ts";
import { fittedOf, hungOf, type Fitted } from "./label-fitted.ts";
import { placesOf, type Places } from "./label-places.ts";
import type { Picks } from "./picks.ts";
import { objectWords } from "./row-words.ts";
import { Steady } from "./steady.ts";

/** A module's string, or its micro-inverter's AC circuit, and its place in the wiring order
 * (#961, #972). */
export interface Wired {
  readonly name: string;
  /** From 1. */
  readonly place: number;
  /** How many modules the string holds, or micro-inverters the circuit. */
  readonly of: number;
}

/** What a label says: a selected object's kind and the engine's values for it. A module says its
 * string and its place in it, a string its module count and cold voltage (#961); live values wait
 * for #911. */
export interface Said {
  readonly kind: Kind;
  /** What the inspector calls it. */
  readonly name: string;
  readonly values?: Derived;
  /** A module in a string, or under a micro-inverter on an AC circuit: which, and where in its
   * wiring order. */
  readonly wired?: Wired;
  /** An optimizer, micro-inverter or AC circuit: its type and modules, or its micro-inverters. */
  readonly fitted?: Fitted;
}

export interface Label {
  readonly id: Id;
  readonly says: Said;
  /** Where its object shows now: its leader's end. */
  readonly at: Pixel;
  /** Where its object showed across the canvas when the label last followed: its row is laid from
   * it. */
  readonly x: number;
}

/** The picked string's label and the corners round the module it hangs at. */
interface Strung {
  readonly label: Label;
  readonly corners: Places["corners"];
}

/** Where `one` stands among `all`, by name, from 1. */
const placed = (name: string, all: readonly Id[], one: Id): Wired => ({
  name,
  place: all.indexOf(one) + 1,
  of: all.length,
});

/** Micro-inverter `micro`'s AC circuit and its place there, as `reading` reads them. */
function circuitedOf(micro: Id, reading: Reading | undefined): Wired | undefined {
  const under = reading?.derived.get(micro);
  const id = under?.kind === "microInverter" ? under.acCircuit : undefined;
  const circuit = id === undefined ? undefined : reading?.derived.get(id);

  return circuit?.kind === "acCircuit"
    ? placed(circuit.name, circuit.microInverters, micro)
    : undefined;
}

/** A module's string and its place in it, or, under a micro-inverter, the AC circuit that is
 * on and its place there (#972), as `reading` reads them; none where it is in none. */
function wiredOf(
  id: Id,
  values: Derived | undefined,
  reading: Reading | undefined,
): Wired | undefined {
  if (values?.kind !== "module") return undefined;

  if (values.microInverter !== undefined) return circuitedOf(values.microInverter, reading);

  const string = values.string === undefined ? undefined : reading?.derived.get(values.string);

  return string?.kind === "string" ? placed(string.name, string.modules, id) : undefined;
}

/** A box on a canvas, in pixels. */
export interface Around {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A canvas's labels: its rows go round `around`, held as each label's `x` is. */
export interface Labelled {
  readonly canvas: Canvas;
  readonly around: Around;
  readonly labels: readonly Label[];
}

/** What the labels are made from. */
export interface Labelling {
  readonly picks: Picks;
  readonly views: {
    readonly shown: Readonly<Record<string, Seen>>;
    sizeOf: (name: string) => Canvas;
  };
  /** A drag runs: the value box speaks, and no label shows. */
  readonly running: () => boolean;
  /** The string the Strings level picked, which has a label at its first module. */
  readonly string: () => Id | undefined;
  /** What the engine reads of `ids`; none where it refuses. */
  readonly reading: (ids: readonly Id[]) => Reading | undefined;
}

/** What a canvas's labels were last made of. */
interface Made {
  readonly reading: Reading | undefined;
  readonly answers: number;
  readonly string: Id | undefined;
  readonly running: boolean;
  readonly seen: Readonly<Record<string, Seen>>;
  readonly sizes: readonly Canvas[];
}

export class Labels {
  readonly #from: Labelling;
  #made: Made | undefined;
  #shown: Readonly<Record<string, Labelled>> = {};
  /** Each canvas's held places, by its name. */
  #steady = new Map<string, Steady>();
  /** The selection the places are held for. */
  #ids = "";
  #places: { readonly of: Reading | undefined; readonly places: Places } | undefined;

  constructor(from: Labelling) {
    this.#from = from;
  }

  /** Each canvas's labels, by the host's name for it: another object whenever they change. */
  get shown(): Readonly<Record<string, Labelled>> {
    const { picks, views, running, string } = this.#from;
    const names = Object.keys(views.shown);
    const sizes = names.map((name) => views.sizeOf(name));

    const made = {
      reading: picks.reading,
      answers: picks.answers,
      string: string(),
      running: running(),
      seen: views.shown,
      sizes,
    };

    if (this.#made !== undefined && same(this.#made, made)) return this.#shown;

    this.#forget(sizes);
    this.#made = made;
    this.#shown = Object.fromEntries(names.map((name) => [name, this.#on(name)]));

    return this.#shown;
  }

  /** A new selection or canvas size starts the held places over. */
  #forget(sizes: readonly Canvas[]): void {
    const ids = this.#from.picks.picked.map(({ id }) => id).join();
    const before = this.#made?.sizes ?? [];

    if (ids !== this.#ids || sizes.some((size, i) => size !== before[i])) {
      this.#steady = new Map();
      this.#places = undefined;
    }

    this.#ids = ids;
  }

  #on(name: string): Labelled {
    const { picks, views, running } = this.#from;
    const canvas = views.sizeOf(name);
    const camera = views.shown[name]?.camera;
    const steady = this.#steady.get(name) ?? new Steady();
    const { tops, corners } = this.#placed(picks.picked);

    this.#steady.set(name, steady);

    if (camera === undefined || running()) return { canvas, around: middleOf(canvas), labels: [] };

    const labels = picks.picked.flatMap(({ id, kind }): Label[] => {
      const top = tops.get(id);
      const at = top && pixelOf(camera, canvas, top);
      const values = picks.reading?.derived.get(id);
      const named = objectWords(values === undefined ? { kind } : { kind, values });
      const wired = wiredOf(id, values, picks.reading);
      const fitted = fittedOf(values, picks.reading);

      const says: Said = {
        kind,
        name: named,
        ...(values !== undefined && { values }),
        ...(wired !== undefined && { wired }),
        ...(fitted !== undefined && { fitted }),
      };

      return at === undefined ? [] : [{ id, says, at, x: steady.follow(String(id), at[0]) }];
    });

    const string = this.#string(camera, canvas, steady);

    return {
      canvas,
      around: aroundOf(camera, canvas, [...corners, ...(string?.corners ?? [])], steady),
      labels: string === undefined ? labels : [...labels, string.label],
    };
  }

  /** The string or AC circuit the Strings level picked: its label at its first module, and the
   * corners round the module, where it has one placed. */
  #string(camera: Camera, canvas: Canvas, steady: Steady): Strung | undefined {
    const { picks, string, reading } = this.#from;
    const id = string();
    const hung = id === undefined ? undefined : hungOf(id, reading);

    if (id === undefined || hung === undefined) return undefined;

    const { first, says } = hung;
    const places = placesOf([first], reading([first]), (at) => picks.known.elementOf(at));
    const top = places.tops.get(first);
    const at = top && pixelOf(camera, canvas, top);

    if (at === undefined) return undefined;

    return {
      corners: places.corners,
      label: { id, says, at, x: steady.follow(String(id), at[0]) },
    };
  }

  /** Where the selection's objects stand, worked out again for each new read of it. */
  #placed(picked: readonly Picked[]): Places {
    const { picks } = this.#from;
    const ids = picked.map(({ id }) => id);

    if (this.#places === undefined || this.#places.of !== picks.reading)
      this.#places = {
        of: picks.reading,
        places: placesOf(ids, picks.reading, (id) => picks.known.elementOf(id)),
      };

    return this.#places.places;
  }
}

/** Whether `a` and `b` are made of the same objects. */
const same = (a: Made, b: Made): boolean =>
  a.reading === b.reading &&
  a.answers === b.answers &&
  a.string === b.string &&
  a.running === b.running &&
  a.seen === b.seen &&
  a.sizes.length === b.sizes.length &&
  a.sizes.every((size, i) => size === b.sizes[i]);

const middleOf = ({ width, height }: Canvas): Around => ({
  left: width / 2,
  right: width / 2,
  top: height / 2,
  bottom: height / 2,
});

/** The box round `corners` on `canvas`, each side held; its middle where none shows. */
function aroundOf(
  camera: Camera,
  canvas: Canvas,
  corners: Places["corners"],
  steady: Steady,
): Around {
  const shown = corners.flatMap((corner): Pixel[] => {
    const pixel = pixelOf(camera, canvas, corner);

    return pixel === undefined ? [] : [pixel];
  });

  const xs = shown.map(([x]) => x);
  const ys = shown.map(([, y]) => y);

  if (shown.length === 0) return middleOf(canvas);

  return {
    left: steady.follow("left", Math.min(...xs)),
    right: steady.follow("right", Math.max(...xs)),
    top: steady.follow("top", Math.min(...ys)),
    bottom: steady.follow("bottom", Math.max(...ys)),
  };
}
