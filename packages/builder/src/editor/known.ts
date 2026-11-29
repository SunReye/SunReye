// The scene's elements as the engine lists them (#932, ADR 31), by id only: the editor keeps no
// index of the scene's geometry. The box looks among the parts and faces; a part's building and
// standing come from here; a refusal's buildings and parts, which have no mesh of their own, are
// drawn red with their faces and walls. The list answers during a drag too.
import type { Element, Engine, Id } from "@sunreye/scene";
import { ROOF_KIND_LIST } from "./roof-kinds.ts";

interface Listed {
  readonly elements: readonly Element[];
  readonly byId: ReadonlyMap<Id, Element>;
}

export class Known {
  readonly #engine: Pick<Engine, "elements" | "read">;
  /** The list as last read, and by id; none once an answer may have changed it. */
  #listed: Listed | undefined;

  constructor(engine: Pick<Engine, "elements" | "read">) {
    this.#engine = engine;
  }

  /** An answer came: the list is read again when next asked. */
  changed(): void {
    this.#listed = undefined;
  }

  #read(): Listed {
    if (this.#listed === undefined) {
      const elements = this.#engine.elements();

      this.#listed = { elements, byId: new Map(elements.map((element) => [element.id, element])) };
    }

    return this.#listed;
  }

  #elements(): ReadonlyMap<Id, Element> {
    return this.#read().byId;
  }

  /** Every element, sorted by id: the same object until an answer may have changed it. */
  get elements(): readonly Element[] {
    return this.#read().elements;
  }

  /** Element `id`; none where the scene has none. */
  elementOf(id: Id): Element | undefined {
    return this.#elements().get(id);
  }

  /** The building `id` is, or is of. */
  buildingOf(id: Id): Id | undefined {
    return this.elementOf(id)?.building;
  }

  buildings(): Id[] {
    return this.ofKind("building");
  }

  /** The scene's elements of `kind`, by id. */
  ofKind(kind: "building" | "part" | "face"): Id[] {
    const ids: Id[] = [];

    for (const element of this.#elements().values())
      if (element.kind === kind) ids.push(element.id);

    return ids;
  }

  /** The easternmost point of every building, read; none without a building. */
  eastOf(): number | undefined {
    const buildings = this.buildings();
    const reading = buildings.length === 0 ? undefined : this.#engine.read(buildings);

    if (reading === undefined || "refused" in reading) return undefined;

    const xs = [...reading.derived.values()].flatMap((value) =>
      value.kind === "point" ? [value.x] : [],
    );

    return xs.length === 0 ? undefined : Math.max(...xs);
  }

  /** The meshes `ids` are drawn with: a building's and a part's roof faces and walls, a face's
   * and a wall-line edge's own; none for what has no mesh. */
  meshesOf(ids: readonly Id[]): readonly Id[] {
    const asked = new Set(ids);
    const meshes: Id[] = [];

    if (asked.size === 0) return meshes;

    for (const element of this.#elements().values())
      if (meshed(element) && owned(element, asked)) meshes.push(element.id);

    return meshes;
  }
}

/** Whether `element` is drawn with a mesh of its own: a roof face, an opening, a balcony, a roof
 * chimney, an obstacle, a module, or a wall under its wall-line edge's id, the edges of a part. */
const meshed = ({ kind, part }: Element): boolean =>
  OWN_MESH.has(kind) || (kind === "edge" && part !== undefined);

const OWN_MESH = new Set<Element["kind"]>([
  "face",
  "opening",
  "balcony",
  ...ROOF_KIND_LIST,
  "obstacle",
  "groundSurface",
  "carPlace",
  "fence",
  "module",
]);

/** Whether `element` is one of `asked` or of a building or part asked. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a ReadonlySet is read only; the rule cannot tell.
const owned = ({ id, building, part }: Element, asked: ReadonlySet<Id>): boolean =>
  asked.has(id) || asked.has(building) || (part !== undefined && asked.has(part));
