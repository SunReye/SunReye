// The tints Wire draws strings and AC circuits in (ADR 34): each by its place in id order, round
// again after the last; the editor's, not stored.
const TINTS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

/** The tint of the one at place `at`, from 0. */
export const tintOf = (at: number): string => TINTS[at % TINTS.length] ?? "currentColor";
