// A real pointer through the browser's input pipeline, for the builder's component tests.
import { cdp, type Locator } from "vitest/browser";
import { finish } from "../motion/animations.harness.ts";
import { playFrame } from "../motion/clock.harness.ts";

export type Pointer = "mouse" | "pen" | "touch";

/** Until no closing drawer's scrim is left: it covers the page until its fade has ended. */
async function uncovered(): Promise<void> {
  await finish(
    () => document.querySelector('[data-slot="drawer-overlay"][data-state="closed"]') === null,
  );
}

/** One finger down at `first`, along `rest`, then up. */
async function touch(
  first: readonly [number, number],
  rest: readonly (readonly [number, number])[],
): Promise<void> {
  await cdp().send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: first[0], y: first[1] }],
  });

  for (const [x, y] of rest) {
    // oxlint-disable-next-line no-await-in-loop -- a pointer moves one step at a time.
    await cdp().send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
    // The page takes a move on its next frame: the test's, so no move is folded into the next.
    playFrame();
  }

  await cdp().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** A real pointer, through the browser's input pipeline, from `from` to `to` in page pixels. */
export async function press(
  kind: Pointer,
  path: readonly (readonly [number, number])[],
): Promise<void> {
  const [first, ...rest] = path;

  if (first === undefined) return;

  await uncovered();

  if (kind === "touch") {
    await touch(first, rest);

    return;
  }

  await holdDown(kind, [first, ...rest]);
  await releaseAt(kind, rest.at(-1) ?? first);
}

/** A mouse or pen pressed at the first of `path` and moved along the rest, still held. */
export async function holdDown(
  kind: Exclude<Pointer, "touch">,
  [first, ...rest]: readonly (readonly [number, number])[],
): Promise<void> {
  if (first === undefined) return;

  const mouse = { button: "left", pointerType: kind, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", {
    ...mouse,
    type: "mousePressed",
    x: first[0],
    y: first[1],
  });

  for (const [x, y] of rest) {
    // oxlint-disable-next-line no-await-in-loop -- a pointer moves one step at a time.
    await cdp().send("Input.dispatchMouseEvent", {
      ...mouse,
      type: "mouseMoved",
      buttons: 1,
      x,
      y,
    });
    playFrame();
  }
}

/** A mouse or pen held let go at `at`. */
export async function releaseAt(
  kind: Exclude<Pointer, "touch">,
  [x, y]: readonly [number, number],
): Promise<void> {
  await cdp().send("Input.dispatchMouseEvent", {
    button: "left",
    pointerType: kind,
    clickCount: 1,
    type: "mouseReleased",
    x,
    y,
  });
}

/** One finger taps the middle of what `locator` finds, through the browser's touch input. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- vitest's locator, read only.
export async function tap(locator: Locator): Promise<void> {
  const element = await locator.findElement();

  // A finger scrolls a long sheet to what it taps first.
  element.scrollIntoView({ block: "nearest" });

  // A finger aims at where the target rests: a sheet still sliding would take the tap elsewhere.
  const middle = (): [number, number] => {
    const { left, top, width, height } = element.getBoundingClientRect();

    return [left + width / 2, top + height / 2];
  };

  // Aimed once nothing covers the target and a further step (frame callbacks run, animations
  // ended) moved it no more: a drawer leaving or focus coming back moves it without an animation.
  let last = "";

  await finish(() => {
    const was = last;

    last = JSON.stringify(element.getBoundingClientRect());

    return last === was && element.contains(document.elementFromPoint(...middle()));
  });

  // The browser makes a click of the touch after it ends: the tap is over once it has landed.
  const clicked = new Promise((landed) => {
    element.addEventListener("click", landed, { once: true });
  });

  await press("touch", [middle()]);
  await clicked;
}
