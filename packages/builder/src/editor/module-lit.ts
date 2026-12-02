// What a live dashboard lights its modules with (ADR 35 *Live dashboard*): each string's modules by
// its share of its own peak. Pure.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a ReadonlyMap still has its callbacks. */
import type { Id } from "@sunreye/scene";

/** The faint glow a producing string keeps at least, as a share of peak squared: on a grey day
 * the strings still tell apart. */
export const FAINT = 0.2;

/** How far a string at `share` of its peak lights its modules, 0 to 1: by the share's square,
 * never under the faint glow while it makes anything; none where it makes nothing or no share is
 * known. */
export const lighting = (share?: number | null): number =>
  share === null || share === undefined || share <= 0
    ? 0
    : Math.min(Math.max(share * share, FAINT), 1);

/** Each module of `strings`, its modules by string, with the light its string has among `shares`. */
export function litModules(
  strings: ReadonlyMap<Id, readonly Id[]>,
  shares: ReadonlyMap<Id, number | null>,
): ReadonlyMap<Id, number> {
  return new Map(
    [...strings].flatMap(([string, modules]) => {
      const lit = lighting(shares.get(string));

      return modules.map((module): [Id, number] => [module, lit]);
    }),
  );
}
