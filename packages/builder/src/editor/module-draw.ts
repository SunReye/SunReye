// The modules drawn (ADR 34, #957): every module of the scene in one instanced draw, each a thin
// panel from its place alone, its corner, its across and its up as the engine read them. Red
// where a refusal names it or it needs a new place; a held press's modules lifted off the roof
// (#958); in Wire each tinted in its string's colour, grey in none (#960); a selected one glows in
// the selection's colour, as its outline alone was too faint on a dark panel (#966).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Answer, Derived, Id, ModuleValues } from "@sunreye/scene";
import { cssColour } from "../scene/backdrop.ts";
import { GlowGlide } from "./glow-glide.ts";
import { spanOf, tintedBy, type Tinted } from "./module-loss.ts";
import { rampAt } from "./ramp.ts";
import {
  BoxGeometry,
  Color,
  type Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Vector3,
} from "three";

/** A panel's thickness and lift height off its roof, in metres. */
const THICK = 0.035;
const LIFT = 0.15;
const PANEL = new Color(0x1f2a3a);
const RED = new Color(0xef4444);
const LIFTED = new Color(0x3a4f6e);
const SELECTED = new Color(0x3b82f6);
const GREY = new Color(0x6b7280);
const SNOW = new Color(0xf4f6f9);
const OVER = 0.01;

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
  #selected: readonly Id[] = [];
  /** Wire's tints by module; none outside Wire. */
  #strung: ReadonlyMap<Id, Color> | undefined;
  /** What a module `#strung` leaves out is drawn in. */
  #rest = GREY;
  /** The loss shares last tinted by. */
  #shares: ReadonlyMap<Id, number | null> | undefined;
  /** Snow covers the modules (ADR 23): every panel draws white. */
  #covered = false;
  readonly #glide = new GlowGlide();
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

  /** Snow covers the modules: they draw matte white until clear (ADR 23). */
  cover(covered: boolean): void {
    if (covered === this.#covered) return;

    this.#covered = covered;
    this.#material.roughness = covered ? 0.95 : 0.35;
    this.#material.metalness = covered ? 0 : 0.2;
    this.#colour();
  }

  /** `red` drawn red. */
  paint(red: readonly Id[]): void {
    this.#red = new Set(red);
    this.#colour();
  }

  /** `selected` glowing, where they are modules; coloured again only once it changed. */
  select(selected: readonly Id[]): void {
    if (selected === this.#selected) return;

    this.#selected = selected;
    this.#colour();
  }

  /** `lifted` drawn lifted off the roof; true where that changed what is drawn. */
  lift(lifted: readonly Id[]): boolean {
    if (lifted === this.#lifted) return false;

    this.#lifted = lifted;
    this.#lay();

    return true;
  }

  /** Wire's tints: each module `strung` names in its string's colour, the others in `rest`, grey
   * in Wire; none, outside Wire, and each is the panel it was. */
  tint(strung?: ReadonlyMap<Id, Color>, rest: Color = GREY): void {
    // Wire's tints replace the loss tint: a loss tint shown again is drawn again.
    this.#shares = undefined;
    this.#paint(strung, rest);
  }

  /** Eases module glow toward `lit` over 400 ms unless `instant`; returns true if a frame is owed. */
  ease(lit: ReadonlyMap<Id, number>, now: number, instant: boolean): boolean {
    const step = this.#glide.to(lit, now, instant);

    if (step === "step") this.light(this.#glide.at(now));

    return step !== "none";
  }

  /** Advances an active glow ease to `now` (ms); returns true while still easing. */
  advance(now: number): boolean {
    if (!this.#glide.active) return false;

    this.light(this.#glide.at(now));

    return this.#glide.active;
  }

  get easing(): boolean {
    return this.#glide.active;
  }

  /** Each module of `lit` drawn between its body's colour and `solar`, the solar flow's colour
   * as the page has it by default, as far as its light, 0 to 1; the others in the body's. */
  light(lit: ReadonlyMap<Id, number>, solar: Color = cssColour("var(--e-solar)")): void {
    this.tint(
      new Map([...lit].map(([id, light]) => [id, new Color().copy(PANEL).lerp(solar, light)])),
      PANEL,
    );
  }

  /** The loss tint `look` shows, where its shares changed: every look would recolour them. */
  tintedBy(look: Tinted): void {
    const shares = tintedBy(look);

    if (shares !== this.#shares) this.losses(shares);
  }

  /** The Ertrag level's tints: each module of `shares` from the ramp's bright end at the least
   * loss to its dark end at the most, grey where it makes nothing; none, and each is the panel it
   * was. */
  losses(shares?: ReadonlyMap<Id, number | null>): void {
    this.#shares = shares;

    if (shares === undefined) {
      this.#paint();

      return;
    }

    const { least, most } = spanOf(shares);
    const span = most - least;

    this.#paint(
      new Map(
        [...shares].map(([id, share]) => [
          id,
          share === null
            ? GREY
            : new Color().setRGB(...rampAt(span > 0 ? 1 - (share - least) / span : 1)),
        ]),
      ),
    );
  }

  #paint(strung?: ReadonlyMap<Id, Color>, rest: Color = GREY): void {
    this.#strung = strung;
    this.#rest = rest;
    this.#colour();
  }

  /** The corners of module `id`'s panel just over its glass, round from its lower left; none
   * for a module without a place. */
  corners(id: Id): readonly Vector3[] | undefined {
    const place = this.#places.get(id);

    if (place === undefined) return undefined;

    const matrix = matrixOf(place, this.#lifted.includes(id));
    const over = 1 + OVER / THICK;

    return [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].map(([across = 0, up = 0]) => new Vector3(across, up, over).applyMatrix4(matrix));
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

    if (this.#lifted.includes(id)) return LIFTED;

    if (this.#selected.includes(id)) return SELECTED;

    if (this.#covered) return SNOW;

    return this.#strung === undefined ? PANEL : (this.#strung.get(id) ?? this.#rest);
  }

  #made(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.#geometry, this.#material, capacity);

    mesh.count = 0;
    mesh.castShadow = mesh.receiveShadow = true;

    return mesh;
  }
}
