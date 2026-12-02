// A year's run through the engine handle (ADR 37): whole, or split by UTC month over Web Workers
// and merged (#999). A part crosses as the text the engine wrote, never parsed on the way: a
// parse would lose a negative zero's sign.

import { isKept, isPart, isTaken, isTraced, isYear } from "./replies.js";

/** @import { Engine } from "./engine.d.ts" */
/** @import { Failure } from "./replies.js" */

/** @typedef {(engine: number, input: number, inputLen: number) => bigint} Call */

/**
 * @typedef {object} Calls The handle's calls for a year.
 * @property {Call} engine_year
 * @property {Call} engine_year_part
 * @property {Call} engine_year_merge
 * @property {Call} engine_trace_part
 * @property {Call} engine_kept
 * @property {Call} engine_keep
 */

/**
 * @template Input
 * @typedef {<Header>(call: Call, input: Input, guard: (value: unknown) => value is Header | Failure) => { readonly header: Header, readonly bytes: Uint8Array<ArrayBuffer> }} Sending
 * A call with its input, its reply's frame read.
 */

/**
 * A share of the shading table (#1009): its bytes after the header, or none past its limit.
 * @param {Readonly<Calls>} exports
 * @param {Sending<string>} send
 * @returns {Engine["tracePart"]}
 */
const tracing = (exports, send) => (share, shares, atMost) => {
  const asked = JSON.stringify({ share, shares, ...(atMost !== undefined && { atMost }) });
  const { header, bytes } = send(exports.engine_trace_part, asked, isTraced);

  if ("refused" in header) return header;

  return header.ok === null ? undefined : { ...header.ok, table: bytes };
};

/**
 * @param {Readonly<Calls>} exports
 * @param {Sending<string>} send
 * @param {Sending<Uint8Array>} sendBytes
 * @returns {Pick<Engine, "year" | "yearPart" | "mergeYears" | "tracePart" | "kept" | "keep">}
 */
export const years = (exports, send, sendBytes) => ({
  year: (run) => {
    const { header } = send(exports.engine_year, JSON.stringify(run), isYear);

    return "refused" in header ? header : header.ok;
  },
  yearPart: (run, months) => {
    const text = new TextEncoder().encode(run);
    const input = new Uint8Array(1 + months.length + text.length);

    input[0] = months.length;
    input.set(months, 1);
    input.set(text, 1 + months.length);

    const { header, bytes } = sendBytes(exports.engine_year_part, input, isPart);

    return "refused" in header
      ? header
      : { months: header.ok.months, text: new TextDecoder().decode(bytes) };
  },
  mergeYears: (parts, warranty) => {
    const texts = parts.map(({ text }) => text).join(",");
    const merging = `{"parts":[${texts}],"warranty":${JSON.stringify(warranty ?? null)}}`;
    const { header } = send(exports.engine_year_merge, merging, isYear);

    return "refused" in header ? header : header.ok;
  },
  tracePart: tracing(exports, send),
  kept: () => {
    const { header, bytes } = sendBytes(exports.engine_kept, new Uint8Array(), isKept);
    const table = "refused" in header ? 0 : header.ok.table;

    return { table: bytes.slice(0, table), years: bytes.slice(table) };
  },
  keep: ({ table, years: kept }) => {
    const input = new Uint8Array(4 + table.length + kept.length);

    new DataView(input.buffer).setUint32(0, table.length, true);
    input.set(table, 4);
    input.set(kept, 4 + table.length);

    const { header } = sendBytes(exports.engine_keep, input, isTaken);

    return !("refused" in header) && header.ok;
  },
});
