// What the builder shows of the irradiance maps (ADR 37 *Colour scale*, #1001): the page's results
// service's maps under one scale, less each face that changed since they were made, and the sample
// under the pointer. A face's map is dropped when an answer names its mesh or its deletion, and
// comes back only with the service's next answer: the service's own "stale" flag changes nothing
// here, as it flips with every edit, not with every face. Holds no three.js and draws nothing.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the maps' values are typed arrays. */
import type { Answer, Id, Maps, Refused } from "@sunreye/scene";
import { readingAt, type Reading } from "./reading.ts";
import { scaleOf, type Scale } from "./scale.ts";

/** What of the page's results service the maps need: `Results` is one. */
export interface MapFeed {
  /** What it holds already, where it does; the editor's handle tells only what comes. */
  readonly state?: { readonly maps?: { readonly answer: Maps | Refused; readonly stale: boolean } };
  readonly listen: (
    listener: (state: {
      readonly maps?: { readonly answer: Maps | Refused; readonly stale: boolean };
    }) => void,
  ) => () => void;
}

/** What is shown of the maps, as another object whenever it changes. */
export interface Sighted {
  /** Each face with a map that still holds; none before the first answer. */
  readonly maps: Maps | undefined;
  /** The scene's, from the whole answer: a face going leaves the rest's colours as they were. */
  readonly scale: Scale;
  /** An edit has come since the maps were made ("veraltet"). */
  readonly stale: boolean;
  /** The sample under the pointer. */
  readonly reading: Reading | undefined;
}

/** Why a roof has no map, as the host knows it: no location, with where it is set, or the typical
 * year still being made or not to be had (ADR 37). */
export type MapNote =
  | { readonly kind: "location"; readonly href: string }
  | { readonly kind: "pending" | "archive" };

export type Listener = (state: Sighted) => void;

type Ray = Parameters<typeof readingAt>[2];

const NONE: Sighted = { maps: undefined, scale: { max: 0 }, stale: false, reading: undefined };

export class Sight {
  readonly #listeners = new Set<Listener>();
  #stop: (() => void) | undefined;
  /** The answer the faces below were taken from. */
  #answer: Maps | undefined;
  readonly #dropped = new Set<Id>();
  #scale = NONE.scale;
  #state: Sighted = NONE;
  #ray: Ray | undefined;

  constructor(feed?: MapFeed) {
    if (feed !== undefined) this.follow(feed);
  }

  /** Takes the maps `feed` tells from now on, in place of any it followed before. */
  follow(feed: MapFeed): void {
    this.#stop?.();
    this.#take(feed.state?.maps);
    this.#stop = feed.listen(({ maps }) => {
      this.#take(maps);
      this.#tell();
    });
  }

  get state(): Sighted {
    return this.#state;
  }

  /** Tells `listener` each new state; what it answers stops it. */
  listen(listener: Listener): () => void {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** An engine call's answer: each face it changes the mesh of, or deletes, loses its map. */
  changed({ changed, deleted }: Pick<Answer, "changed" | "deleted">): void {
    const faces = this.#state.maps?.faces ?? [];
    const named = faces.filter(({ id }) => changed.meshes.has(id) || deleted.includes(id));

    if (named.length === 0) return;

    for (const { id } of named) this.#dropped.add(id);

    this.#state = this.#from(this.#state.stale);
    this.#tell();
  }

  /** The pointer over `ray`, or gone; the sample it is over is read where the maps hold. */
  read(ray?: Ray): void {
    this.#ray = ray;

    const reading = this.#readOn(this.#state.maps, this.#state.scale);

    if (reading?.id === this.#state.reading?.id && reading?.value === this.#state.reading?.value)
      return;

    this.#state = { ...this.#state, reading };
    this.#tell();
  }

  dispose(): void {
    this.#stop?.();
    this.#listeners.clear();
  }

  /** The sample `ray` is over on `maps`, where it is over one. */
  #readOn(maps: Maps | undefined, scale: Scale): Reading | undefined {
    return maps && this.#ray && readingAt(maps, scale, this.#ray);
  }

  /** The feed's state: a new answer brings every face's map back, the same one only its flag. */
  #take(shown: NonNullable<MapFeed["state"]>["maps"]): void {
    const answer = shown && !("refused" in shown.answer) ? shown.answer : undefined;

    if (answer !== this.#answer) {
      this.#answer = answer;
      this.#scale = answer === undefined ? NONE.scale : scaleOf(answer);
      this.#dropped.clear();
    }

    this.#state = this.#from(shown?.stale ?? false);
  }

  /** What shows of the answer, its faces that still hold, as `stale` as the service says. */
  #from(stale: boolean): Sighted {
    const answer = this.#answer;
    const scale = this.#scale;

    if (answer === undefined) return { ...NONE, stale };

    const maps =
      this.#dropped.size === 0
        ? answer
        : { faces: answer.faces.filter(({ id }) => !this.#dropped.has(id)) };

    return { maps, scale, stale, reading: this.#readOn(maps, scale) };
  }

  #tell(): void {
    for (const listener of this.#listeners) listener(this.#state);
  }
}
