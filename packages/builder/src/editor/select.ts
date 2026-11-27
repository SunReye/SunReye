// Select (ADR 31): the default mode. It only selects, and its drags navigate (ADR 32): a drag
// orbits the 3D camera and never reaches the engine.
import { orbited, type Pixel } from "./camera.ts";
import { NOTHING, type Tool } from "./tool.ts";

export function select(): Tool {
  /** The pointer that went down, and where it was last seen. */
  let held: { readonly id: number; readonly at: Pixel } | undefined;

  return {
    pointer: ({ phase, id, button, pixel }, { camera, canvas, look }) => {
      if (phase === "down") {
        if (button === 0) held = { id, at: pixel };

        return;
      }

      if (held?.id !== id) return;

      if (phase === "move") {
        look(orbited(camera, [pixel[0] - held.at[0], pixel[1] - held.at[1]], canvas.height));
        held = { id, at: pixel };

        return;
      }

      held = undefined;
    },
    escape: () => false,
    shown: NOTHING,
  };
}
