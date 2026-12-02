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

export class Underlaid {
  /** Drawn: a choice of the person's once the editor is up. */
  shown = $state(false);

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

    this.underlay = $derived.by(() => {
      const laid = lent();
      const onhere = here();

      return laid === undefined
        ? undefined
        : {
            shown: this.shown,
            credit: laid.credit,
            ontoggle: () => {
              this.shown = !this.shown;
            },
            ...(onhere !== undefined && built() === false && { onhere }),
          };
    });

    // The image goes away once, when the first building appears; a choice of the person's wins after.
    $effect(() => {
      const now = built();

      if (this.#on === undefined || now !== true || this.#stood) return;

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
      this.#on?.show(this.shown && this.#lent() !== undefined);
    });
  }

  /** The canvases are there: the image starts drawn over an empty scene, put away over a building. */
  attach(aerials: Aerials, built: boolean): void {
    this.#stood = built;
    this.#on = aerials;
    this.shown = !built;
  }
}
