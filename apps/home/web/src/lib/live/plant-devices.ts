// The plant's devices, as the dashboard's scene waits for them before it shows (#982): an
// equipment object or a flow line of a device the plant lacks is not drawn. Where the core
// refuses, fails or does not answer within `WAIT_MS`, none are read and every device counts as
// known, so the scene never waits on them for good.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's own answers, read in place. */
import type { Core } from "../api/core.ts";
import { Settled } from "../settled.svelte.ts";
import { seriesSupport, type SeriesSupport } from "./plant-facts.ts";

/** How long the scene waits for the devices, in ms. */
const WAIT_MS = 2000;

const waited = () =>
  new Promise<void>((done) => {
    setTimeout(done, WAIT_MS);
  });

export type Read = ReadonlySet<number> | undefined;

/** The plant's devices by id; none where they cannot be read in time. `wait` ends the time. */
export function plantDevices(
  core: Readonly<Pick<Core, "devices">>,
  wait: () => Promise<void> = waited,
): Promise<Read> {
  const read = async (): Promise<Read> => {
    try {
      const devices = await core.devices();

      return "problem" in devices ? undefined : new Set(devices.map(({ id }) => id));
    } catch {
      return undefined;
    }
  };

  const late = async (): Promise<undefined> => {
    await wait();
  };

  return Promise.race([read(), late()]);
}

const NO_SUPPORT: SeriesSupport = { estimated: {}, published: {} };

/** By device id, its estimated series (ADR 17), what a chip marks "≈" with, and the series its
 * profile publishes, which an inverter's chip reads by: none until capabilities are read. Made in
 * a `$derived` of `core`, a late answer to an older read never shows. */
export const supportOf = (core: Readonly<Pick<Core, "capabilities">>): Settled<SeriesSupport> =>
  new Settled(seriesSupport(core), NO_SUPPORT);
