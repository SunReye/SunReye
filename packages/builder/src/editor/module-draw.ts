// The modules drawn (ADR 34, #957): every module of the scene in one instanced draw, each a thin
// panel from its place alone, its corner, its across and its up as the engine read them. Red
// where a refusal names it or it needs a new place; a held press's modules lifted off the roof
// (#958).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Answer, Derived, Id, ModuleValues } from "@sunreye/scene";
import {
  BoxGeometry,
  Color,
  type Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Vector3,
} from "three";

/** A panel's thickness over its place, in metres. */
const THICK = 0.035;

/** How far a lifted panel stands off its place, in metres. */
const LIFT = 0.15;

const PANEL = new Color(0x1f2a3a);
const RED = new Color(0xef4444);
const LIFTED = new Color(0x3a4f6e);

/** One module's panel: a unit box from its corner along its across, its up and its normal. */
function matrixOf({ corner, across, up }: Placed, lifted: boolean): Matrix4 {
  const sideways = new Vector3(...across);
  const upward = new Vector3(...up);
  const normal = new Vector3().crossVectors(sideways, upward).normalize();

  if (normal.y < 0) normal.negate();

  const at = new Vector3(...corner).addScaledVector(normal, lifted ? LIFT : 0);

  return new Matrix4().makeBasis(sideways, upward, normal.multiplyScalar(THICK)).setPosition(at);
}

type Placed = Required<Pick<ModuleValues, "corner" | "across" | "up">> & ModuleValues;

const placed = (value: ModuleValues): value is Placed =>
  value.corner !== undefined && value.across !== undefined && value.up !== undefined;

export class ModuleDraw {
  readonly #geometry = new BoxGeometry().translate(0.5, 0.5, 0.5);
  readonly #material = new MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 });
  readonly #places = new Map<Id, Placed>();
  #red: ReadonlySet<Id> = new Set();
  #lifted: readonly Id[] = [];
  #mesh = this.#made(16);

  /** The draw: none of its instances where no module is placed. */
  get mesh(): InstancedMesh {
    return this.#mesh;
  }

  /** Draws the modules an answer changed, the draw in `group` while it holds one. True where it
   * changed any. */
  show({ changed, deleted }: Pick<Answer, "changed" | "deleted">, group: Group): boolean {
    let laid = false;

    for (const [id, value] of changed.derived) laid = this.#learn(id, value) || laid;

    for (const id of deleted) laid = this.#places.delete(id) || laid;

    if (!laid) return false;

    group.remove(this.#mesh);
    this.#lay();

    if (this.#mesh.count > 0) group.add(this.#mesh);

    return true;
  }

  /** Takes in a changed value: a module's place, or its place gone. True where it was one. */
  #learn(id: Id, value: Derived): boolean {
    if (value.kind !== "module") return false;

    if (placed(value)) this.#places.set(id, value);
    else this.#places.delete(id);

    return true;
  }

  /** `red` drawn red. */
  paint(red: readonly Id[]): void {
    this.#red = new Set(red);
    this.#colour();
  }

  /** `lifted` drawn lifted off the roof; true where that changed what is drawn. */
  lift(lifted: readonly Id[]): boolean {
    if (lifted === this.#lifted) return false;

    this.#lifted = lifted;
    this.#lay();

    return true;
  }

  /** Lays every instance again from the places. */
  #lay(): void {
    const places = [...this.#places].toSorted(([a], [b]) => a - b);

    if (places.length > this.#mesh.instanceMatrix.count) {
      this.#mesh.dispose();
      this.#mesh = this.#made(places.length * 2);
    }

    for (const [index, [id, place]] of places.entries())
      this.#mesh.setMatrixAt(index, matrixOf(place, this.#lifted.includes(id)));

    this.#mesh.count = places.length;
    this.#mesh.instanceMatrix.needsUpdate = true;
    this.#mesh.boundingSphere = this.#mesh.boundingBox = null;
    this.#colour();
  }

  dispose(): void {
    this.#mesh.dispose();
    this.#geometry.dispose();
    this.#material.dispose();
  }

  #colour(): void {
    const places = [...this.#places].toSorted(([a], [b]) => a - b);

    for (const [index, [id, place]] of places.entries())
      this.#mesh.setColorAt(index, this.#tint(id, place));

    if (this.#mesh.instanceColor !== null) this.#mesh.instanceColor.needsUpdate = true;
  }

  #tint(id: Id, { needsNewPlace }: Placed): Color {
    if (this.#red.has(id) || needsNewPlace) return RED;

    return this.#lifted.includes(id) ? LIFTED : PANEL;
  }

  #made(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.#geometry, this.#material, capacity);

    mesh.count = 0;
    mesh.castShadow = mesh.receiveShadow = true;

    return mesh;
  }
}
