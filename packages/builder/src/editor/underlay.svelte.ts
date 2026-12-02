// The aerial image the host lends the editor (ADR 33), as the editor shows it: laid on each
// canvas's floor once decoded, drawn or put away by the toggle, which starts shown while the scene
// has no building and puts it away once, when the first one appears. Made in the editor's component, which owns its effects.
import type { Corners } from "./camera.ts";
import type { Aerials } from "./renderer.ts";

/** The picture the host lends: where it is, where its four corners lie and whose it is. */
export interface Lent {
  /** An object URL of the picture. */
  readonly url: string;
  /** Scene metres `[x, z]`: top left, top right, bottom right, bottom left. */
  readonly corners: Corners;
  /** The credit line, shown while the image is. */
  readonly credit: string;
}

/** What a canvas shows of it. */
export interface Underlay {
  /** The image is drawn on the floor. */
  readonly shown: boolean;
  readonly credit: string;
  /** The model's opacity over the image, 0.2 to 1. */
  readonly opacity: number;
  /** The opacity slider in the view controls. */
  readonly onopacity: (share: number) => void;
  /** The toggle in the view controls. */
  readonly ontoggle: () => void;
  /** "My house is here": offered while no building stands; told the place clicked, in scene metres
   * (+x east, +z south). */
  readonly onhere?: (at: { readonly x: number; readonly z: number }) => void;
}

/** Lays `laid` on the canvases once its picture is decoded, while `current`; none takes the one laid
 * up. A picture that does not decode is none: the floor stays bare. */
async function laying(
  aerials: Aerials | undefined,
  laid: Lent | undefined,
  current: () => boolean,
): Promise<void> {
  if (aerials === undefined) return;

  if (laid === undefined) {
    aerials.lay();

    return;
  }

  const image = new Image();

  image.src = laid.url;

  try {
    await image.decode();
  } catch {
    return;
  }

  if (current()) aerials.lay({ image, corners: laid.corners });
}

/** The least opacity the model is drawn at: any less and it cannot be told from the image. */
export const LEAST = 0.2;

export class Underlaid {
  /** Drawn: a choice of the person's once the editor is up. */
  #shown = $state(false);

  /** How opaque the model is drawn over the image: whole again whenever the image is put away,
   * and never kept. */
  #opacity = $state(1);

  readonly #lent: () => Lent | undefined;

  /** A building has stood in this session, so the image was put away for it already. */
  #stood = false;

  #on = $state.raw<Aerials>();

  /** What the canvases are given: none where the host lends no image. */
  readonly underlay: Underlay | undefined;

  constructor(
    lent: () => Lent | undefined,
    here: () => Underlay["onhere"],
    built: () => boolean | undefined,
  ) {
    this.#lent = lent;
    this.underlay = $derived.by(() => this.#offered(here(), built()));

    // The image goes away once, when the first building appears; a choice of the person's wins after.
    $effect(() => {
      if (this.#on === undefined || built() !== true || this.#stood) return;

      this.#stood = true;
      this.shown = false;
    });

    $effect(() => {
      const aerials = this.#on;
      const laid = lent();
      let current = true;

      void laying(aerials, laid, () => current);

      return () => {
        current = false;
      };
    });

    $effect(() => {
      const drawn = this.shown && this.#lent() !== undefined;

      this.#on?.show(drawn);
      this.#on?.fade(drawn ? this.#opacity : 1);
    });
  }

  /** What the canvases are given of the image lent: "My house is here" while no building stands. */
  #offered(onhere: Underlay["onhere"], built: boolean | undefined): Underlay | undefined {
    const laid = this.#lent();

    if (laid === undefined) return undefined;

    return {
      shown: this.shown,
      credit: laid.credit,
      opacity: this.#opacity,
      onopacity: this.#dim,
      ontoggle: () => {
        this.shown = !this.shown;
      },
      ...(onhere !== undefined && built === false && { onhere }),
    };
  }

  /** The model's opacity, held between the least it is drawn at and whole. */
  readonly #dim = (share: number): void => {
    this.#opacity = Math.min(1, Math.max(LEAST, share));
  };

  get shown(): boolean {
    return this.#shown;
  }

  set shown(shown: boolean) {
    this.#shown = shown;

    if (!shown) this.#opacity = 1;
  }

  /** The canvases are there: the image starts drawn over an empty scene, put away over a building. */
  attach(aerials: Aerials, built: boolean): void {
    this.#stood = built;
    this.#on = aerials;
    this.shown = !built;
  }
}
