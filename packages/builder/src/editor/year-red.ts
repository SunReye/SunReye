// A refused year's ids drawn red in Ertrag (ADR 37, story 99): each meshed element by its own
// mesh, a string by its modules. Elsewhere the scene shows only the last step's refusal.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's parts change in place. */
import type { Engine, Id } from "@sunreye/scene";
import type { State } from "../results/service.ts";
import { edits } from "./filter.ts";
import type { Picking } from "./picking.ts";
import type { Picks } from "./picks.ts";
import { readKinds } from "./read-kinds.ts";
import type { Timing } from "./time.ts";

type Answer = NonNullable<State["year"]>["answer"];

export class YearRed {
  readonly #engine: Pick<Engine, "read" | "elements">;
  readonly #picks: Pick<Picks, "filter" | "known">;
  readonly #results: Timing["results"];
  /** The answer the meshes are of, and they. */
  #of: { readonly answer: Answer; readonly red: readonly Id[] } | undefined;
  /** The picking last given, and what it shows with the year's red. */
  #shown:
    | { readonly given: Picking; readonly red: readonly Id[]; readonly shown: Picking }
    | undefined;

  constructor(
    engine: Pick<Engine, "read" | "elements">,
    picks: Pick<Picks, "filter" | "known">,
    results: Timing["results"],
  ) {
    this.#engine = engine;
    this.#picks = picks;
    this.#results = results;
  }

  /** `given` with the year's refused ids red where the filter in force shows and edits nothing. */
  // fallow-ignore-next-line unused-class-member -- the editor calls it through its parts.
  picking(given: Picking): Picking {
    const red = edits(this.#picks.filter) ? [] : this.#red();

    if (red.length === 0) return given;

    if (this.#shown?.given !== given || this.#shown.red !== red)
      this.#shown = { given, red, shown: { ...given, red: [...new Set([...given.red, ...red])] } };

    return this.#shown.shown;
  }

  #red(): readonly Id[] {
    const answer = this.#results?.state.year?.answer;

    if (answer === undefined) return [];

    if (this.#of?.answer !== answer) this.#of = { answer, red: this.#meshesOf(answer) };

    return this.#of.red;
  }

  /** The meshes of a refusal's ids: each meshed one's own, and each string's modules. */
  #meshesOf(answer: Answer): readonly Id[] {
    if (!("refused" in answer)) return [];

    const asked = new Set(answer.refused.ids);

    const strung = readKinds(this.#engine, this.#engine.elements(), ["module"]).flatMap(
      ([id, { string }]) => (string !== undefined && asked.has(string) ? [id] : []),
    );

    return [...new Set([...this.#picks.known.meshesOf(answer.refused.ids), ...strung])];
  }
}
