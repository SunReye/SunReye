/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
// The flow lines drawn (#984, #985, ADR 34): in the editor each line solid in its source's 2D flow
// colour; on the dashboard each rests as a faint cable, or carries dashes along it in its power's
// direction at the 2D flow's crossing time, and a line of a removed device is not drawn. Time is
// what `advance` is handed: nothing here reads a clock.
import { expect, test } from "bun:test";
import type { FlowLine } from "@sunreye/scene";
import { Color } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { FlowDraw, type Flowing } from "../../../../../../packages/builder/src/editor/flow-draw.ts";

/** Each colour asked for, as a colour of its own. */
function colours() {
  const asked: string[] = [];

  return {
    asked,
    of: (css: string) => {
      asked.push(css);

      return new Color(asked.indexOf(css) / 10, 0, 0);
    },
  };
}

/** A line 10 m long along x from what `from` names. */
const line = (from: number, kind: FlowLine["kind"], points = 2): FlowLine => ({
  from,
  to: 0,
  kind,
  current: kind === "string" ? "dc" : "ac",
  points:
    points === 0
      ? []
      : [
          [0, 0, 0],
          [10, 0, 0],
        ],
});

function drawn(flows: FlowDraw, from: number) {
  const found = flows.group.getObjectByName(`flow ${String(from)}`);

  if (!(found instanceof Line2)) throw new TypeError(`no line from ${String(from)}`);

  return { line: found, material: found.material };
}

const flowing = (way: Flowing["way"], share = 0.5, dur = 2): Flowing => ({
  colour: "var(--e-solar)",
  way,
  share,
  dur,
});

test("in the editor each line is solid and wide in its source's 2D flow colour", () => {
  const { asked, of } = colours();
  const flows = new FlowDraw(of);

  flows.show([line(1, "string"), line(2, "battery"), line(3, "wallbox"), line(4, "meter")]);

  expect(asked.map((css) => /^var\((--[a-z-]+)/u.exec(css)?.[1])).toEqual([
    "--e-solar",
    "--e-battery",
    "--e-ev",
    "--e-import",
  ]);

  for (const from of [1, 2, 3, 4]) {
    const { material } = drawn(flows, from);

    expect(material.dashed).toBe(false);
    expect(material.linewidth).toBeGreaterThanOrEqual(3);
  }

  expect(flows.advance(0)).toBe(false);
});

test("a flowing line's dashes travel its length in its crossing time, backwards when it runs back", () => {
  const flows = new FlowDraw(colours().of);

  flows.show([line(1, "string"), line(2, "battery")]);

  expect(
    flows.live(
      new Map([
        [1, flowing("forward", 0.5, 2)],
        [2, flowing("back", 1, 4)],
      ]),
      false,
    ),
  ).toBe(true);

  const forward = drawn(flows, 1).material;
  const back = drawn(flows, 2).material;

  expect([forward.dashed, back.dashed]).toEqual([true, true]);
  // The 2D flow's lite rail: 2 px and 3 px more at the plant's peak.
  expect([forward.linewidth, back.linewidth]).toEqual([3.5, 5]);

  expect(flows.advance(1000)).toBe(true);

  const [from, other] = [forward.dashOffset, back.dashOffset];

  expect(flows.advance(1200)).toBe(true);
  // 10 m in 2 s, a fifth of a second on; 10 m in 4 s the other way.
  expect(forward.dashOffset - from).toBeCloseTo(-1, 9);
  expect(back.dashOffset - other).toBeCloseTo(0.5, 9);
});

test("a resting line is a faint cable, a removed device's is not drawn, and neither moves", () => {
  const flows = new FlowDraw(colours().of);

  flows.show([line(1, "string"), line(2, "wallbox")]);
  flows.live(
    new Map([
      [1, flowing("rest")],
      [2, flowing("hidden")],
    ]),
    false,
  );

  const resting = drawn(flows, 1);

  expect(resting.material.dashed).toBe(false);
  expect(resting.material.opacity).toBeLessThan(0.4);
  expect(drawn(flows, 2).line.visible).toBe(false);
  expect(flows.advance(0)).toBe(false);
  expect(flows.advance(1000)).toBe(false);
});

test("with nothing to move, a flowing line is lit and still", () => {
  const flows = new FlowDraw(colours().of);

  flows.show([line(1, "string")]);
  flows.live(new Map([[1, flowing("forward", 1)]]), true);

  const { material } = drawn(flows, 1);

  expect(material.dashed).toBe(false);
  expect(material.opacity).toBeCloseTo(0.88, 9);
  expect(flows.advance(0)).toBe(false);
});

const halfway = () => new Map([[1, flowing("forward", 0.5, 2)]]);

test("a tick that changes no line changes nothing, and a line that went is taken away", () => {
  const flows = new FlowDraw(colours().of);

  flows.show([line(1, "string")]);

  expect(flows.live(halfway(), false)).toBe(true);
  expect(flows.live(halfway(), false)).toBe(false);

  flows.show([line(1, "string", 0)]);

  expect(flows.group.children).toHaveLength(0);
  expect(flows.advance(0)).toBe(false);
});

test("once live states are handed, a line drawn new rests until one names it", () => {
  const flows = new FlowDraw(colours().of);

  flows.live(new Map(), false);
  flows.show([line(1, "string")]);

  expect(drawn(flows, 1).material.opacity).toBeLessThan(0.4);
});
