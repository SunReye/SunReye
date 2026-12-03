// The light a lit pane spills (ADR 35 *Night*), over the studio floor it lies on.
import { expect, test } from "bun:test";
import { Vector2 } from "three";
import { Glow } from "./src/editor/glow.ts";
import { ground } from "./src/scene/backdrop.ts";

test("the spill draws after the studio floor: both are see-through, and three.js draws such by render order before distance, so a floor drawn later covered the spill on it", () => {
  const floor = ground({
    centre: { value: new Vector2() },
    start: { value: 10 },
    end: { value: 20 },
  });

  expect(floor.material).toHaveProperty("transparent", true);
  expect(new Glow().spill.renderOrder).toBeGreaterThan(floor.renderOrder);
});
