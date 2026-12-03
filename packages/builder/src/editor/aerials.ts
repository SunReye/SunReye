// The aerial image on every canvas's floor (ADR 33), told to each canvas's renderer as one.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an image and three.js renderers change in place. */
import type { Corners } from "./camera.ts";
import type { Renderer } from "./renderer.ts";

/** The aerial image on every canvas's floor (ADR 33). */
export interface Aerials {
  /** Lays `image` by its `corners`; none takes the one laid up. */
  readonly lay: (laid?: { readonly image: TexImageSource; readonly corners: Corners }) => void;
  /** Draws it or puts it away. */
  readonly show: (drawn: boolean) => void;
  /** Draws the model at `share` of its opacity, 0 to 1, so the image shows through it. */
  readonly fade: (share: number) => void;
}

/** `renderers` told as one, for the aerial image. */
export function fannedAerial(renderers: readonly Renderer[]): Aerials {
  return {
    lay: (laid) => {
      for (const renderer of renderers) renderer.aerial(laid);
    },
    show: (drawn) => {
      for (const renderer of renderers) renderer.aerialShown(drawn);
    },
    fade: (share) => {
      for (const renderer of renderers) renderer.fade(share);
    },
  };
}
