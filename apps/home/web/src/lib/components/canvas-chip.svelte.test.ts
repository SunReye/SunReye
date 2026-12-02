// A canvas chip (ADR 21): every menu, popover, dropdown and tooltip the builder opens over its
// canvas has no backdrop blur, by one variant of the kit's own content.
import { expect, test } from "vitest";
import { render } from "vitest-browser-svelte";
import "../../app.css";
import Harness from "./canvas-chip.harness.svelte";

const KINDS = ["context-menu", "context-menu-sub", "dropdown-menu", "popover", "tooltip"] as const;

/** The open overlay's surface. */
const surface = (kind: (typeof KINDS)[number]) =>
  document.querySelector(`[data-slot="${kind}-content"]`);

/** Whether the surface blurs what lies behind it. */
function blurs(element: Element | null): boolean {
  if (element === null) throw new Error("the overlay is not open");

  return getComputedStyle(element).backdropFilter !== "none";
}

for (const kind of KINDS) {
  test(`the ${kind}'s canvas chip does not blur the canvas`, async () => {
    await render(Harness, { kind, variant: "canvas-chip" });
    await expect.poll(() => surface(kind)).not.toBeNull();

    expect(blurs(surface(kind))).toBe(false);
  });
}

for (const kind of ["context-menu", "context-menu-sub", "dropdown-menu", "popover"] as const) {
  test(`the ${kind} blurs its backdrop without the variant`, async () => {
    await render(Harness, { kind });
    await expect.poll(() => surface(kind)).not.toBeNull();

    expect(blurs(surface(kind))).toBe(true);
  });
}
