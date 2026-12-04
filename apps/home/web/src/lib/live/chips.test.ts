/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { arrange, type Box, type Frame } from "./chips.ts";

const PHONE: Frame = { width: 365, height: 521, top: 150 };

const PLANT = [
  { kind: "string" },
  { kind: "string" },
  { kind: "string" },
  { kind: "string" },
  { kind: "grid" },
  { kind: "house" },
  { kind: "inverter" },
  { kind: "battery" },
  { kind: "ev" },
] as const;

function overlaps(a: Box, b: Box): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}

describe("chips at phone width", () => {
  test("stay inside the viewport and wrap without overlap", () => {
    const boxes = arrange(PLANT, PHONE);

    expect(boxes).toHaveLength(PLANT.length);

    for (const [i, box] of boxes.entries()) {
      expect(box.x - box.w / 2).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w / 2).toBeLessThanOrEqual(PHONE.width);
      expect(box.y - box.h / 2).toBeGreaterThanOrEqual(PHONE.top);
      expect(box.y + box.h / 2).toBeLessThanOrEqual(PHONE.height);

      for (const other of boxes.slice(i + 1)) expect(overlaps(box, other)).toBe(false);
    }
  });

  test("centres strings beneath the headline and equipment at the bottom", () => {
    const [first, second, third, wrapped, grid, house, inverter, battery, car] = arrange(
      PLANT,
      PHONE,
    );

    expect(first!.y - first!.h / 2).toBe(PHONE.top + 8);
    expect(second!.y).toBe(first!.y);
    expect(third!.y).toBe(first!.y);
    expect(second!.x).toBe(PHONE.width / 2);
    expect(wrapped!.y).toBeGreaterThan(first!.y);
    expect(wrapped!.x).toBe(PHONE.width / 2);
    expect(grid!.y + grid!.h / 2).toBe(PHONE.height - 8);
    expect(grid!.y).toBe(house!.y);
    expect(car!.y).toBeLessThan(house!.y);
    expect(battery!.y).toBe(inverter!.y);
    expect(inverter!.y).toBeLessThan(car!.y);
  });
});
