// Wire drawn over the model (ADR 35 *Strings: Wire mode*, #960, #972): every string's modules, and
// every AC circuit's micro-inverters' modules, tinted in its colour, its wiring order a thin line
// through their middles from a start marker, and the modules to wire outlined with a line of their
// own. Overlays, drawn through the model; outside
// Wire nothing of it is drawn and the modules are the panels they were.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Id } from "@sunreye/scene";
import {
  BufferGeometry,
  Color,
  Group,
  Line,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  SphereGeometry,
  Vector3,
} from "three";
import type { ModuleDraw } from "./module-draw.ts";

/** A string as Wire draws it: its colour as the page styles it, and its modules in order. */
export interface Strung {
  readonly colour: string;
  readonly values: { readonly modules: readonly Id[] };
}

/** An AC circuit as Wire draws it (#972): its colour, and its micro-inverters' modules in wiring
 * order, tinted and run through as a string's. */
export interface Circuited {
  readonly colour: string;
  readonly modules: readonly Id[];
}

/** What Wire draws: the strings, and the AC circuits. */
export interface Wired {
  readonly strings: readonly Strung[];
  readonly circuits?: readonly Circuited[];
}

/** Each `Wired` drawn, as one list: the same list while it is the same. */
const runs = new WeakMap<Wired, readonly Strung[]>();

/** The strings and AC circuits of `wired`, as Wire draws them: the same list for the same. */
export function runsOf(wired: Wired): readonly Strung[] {
  const { strings, circuits = [] } = wired;

  if (circuits.length === 0) return strings;

  const kept = runs.get(wired) ?? [
    ...strings,
    ...circuits.map(({ colour, modules }) => ({ colour, values: { modules } })),
  ];

  runs.set(wired, kept);

  return kept;
}

/** The colour of the modules to wire: the selection's. */
const SELECTED = new Color(0x2563eb);

/** A start marker's radius, in metres. */
const MARKER = 0.07;

/** The middle of the panel between `corners`. */
const middleOf = (corners: readonly Vector3[]): Vector3 =>
  corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(corners.length);

export class WireDraw {
  readonly group = new Group();
  readonly #modules: ModuleDraw;
  /** A CSS colour as three.js draws it, each resolved once. */
  readonly #colourOf: (css: string) => Color;
  readonly #colours = new Map<string, Color>();
  readonly #marker = new SphereGeometry(MARKER, 12, 8);
  #strings: readonly Strung[] | undefined;
  #toWire: readonly Id[] = [];
  /** The modules are tinted: Wire is drawn. */
  #drawn = false;
  /** What the lines and markers drawn hold on the GPU. */
  #held: { dispose: () => void }[] = [];

  constructor(modules: ModuleDraw, colourOf: (css: string) => Color) {
    this.#modules = modules;
    this.#colourOf = colourOf;
    this.group.renderOrder = 3;
  }

  /** Draws `strings` and the modules `toWire`; no strings, outside Wire, draws nothing. The same
   * ones again change nothing. */
  draw(strings: readonly Strung[] | undefined, toWire: readonly Id[]): void {
    const before = this.#toWire;
    const same = toWire.length === before.length && toWire.every((id, at) => id === before[at]);

    if (strings === this.#strings && same) return;

    this.#strings = strings;
    this.#toWire = toWire;
    this.trace();
  }

  /** Draws again from the modules' places: after an answer, which may have moved them. Outside
   * Wire, with nothing drawn, it does nothing. */
  trace(): void {
    const strings = this.#strings;

    if (strings === undefined && !this.#drawn) return;

    this.#clear();
    this.#drawn = strings !== undefined;

    if (strings === undefined) {
      this.#modules.tint();

      return;
    }

    const tints = new Map<Id, Color>();

    for (const { colour, values } of strings) {
      const tint = this.#resolved(colour);

      for (const module of values.modules) tints.set(module, tint);

      this.#run(values.modules, tint);
    }

    this.#modules.tint(tints);
    this.#run(this.#toWire, SELECTED);

    for (const module of this.#toWire) this.#outline(module);
  }

  dispose(): void {
    this.#clear();
    this.#marker.dispose();
  }

  #resolved(css: string): Color {
    const kept = this.#colours.get(css) ?? this.#colourOf(css);

    this.#colours.set(css, kept);

    return kept;
  }

  /** A line through the middles of `modules` in order, from a marker on the first. */
  #run(modules: readonly Id[], colour: Color): void {
    const middles = modules.flatMap((module) => {
      const corners = this.#modules.corners(module);

      return corners === undefined ? [] : [middleOf(corners)];
    });

    const [first] = middles;

    if (first === undefined) return;

    const paint = new MeshBasicMaterial({ color: colour, depthTest: false });
    const marker = new Mesh(this.#marker, paint);
    const line = new BufferGeometry().setFromPoints(middles);
    const stroke = new LineBasicMaterial({ color: colour, depthTest: false });

    marker.position.copy(first);
    this.#held.push(paint, line, stroke);
    this.#add(marker, "start");
    this.#add(new Line(line, stroke), "order");
  }

  /** The outline of module `id`'s panel. */
  #outline(id: Id): void {
    const corners = this.#modules.corners(id);

    if (corners === undefined) return;

    const loop = new BufferGeometry().setFromPoints([...corners]);
    const stroke = new LineBasicMaterial({ color: SELECTED, depthTest: false });

    this.#held.push(loop, stroke);
    this.#add(new LineLoop(loop, stroke), "outline");
  }

  #add(object: Object3D, name: string): void {
    object.name = name;
    object.renderOrder = 3;
    this.group.add(object);
  }

  #clear(): void {
    for (const held of this.#held) held.dispose();

    this.#held = [];
    this.group.clear();
  }
}
