// What a live view needs beside the stream: the layout's strings, which series are estimated and
// which have stored history.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's own answers, read in place. */
import type { Core, PvString } from "../api/core.ts";

/** The layout's strings; none while it cannot be read. */
export async function layoutStrings(
  core: Readonly<Pick<Core, "layout">>,
): Promise<readonly PvString[]> {
  const layout = await core.layout().catch(() => null);

  return layout !== null && "strings" in layout ? layout.strings : [];
}

/** By device id, its estimated series (ADR 17) and the series its profile publishes; none
 * while capabilities cannot be read. */
export interface SeriesSupport {
  readonly estimated: Record<string, readonly string[]>;
  readonly published: Record<string, readonly string[]>;
}

export async function seriesSupport(
  core: Readonly<Pick<Core, "capabilities">>,
): Promise<SeriesSupport> {
  const caps = await core.capabilities().catch(() => null);
  const devices = caps !== null && "devices" in caps ? Object.entries(caps.devices) : [];

  const each = (of: (support: { estimated: string[]; series: string[] }) => string[]) =>
    Object.fromEntries(
      devices.flatMap(([d, support]) => (support === undefined ? [] : [[d, of(support)] as const])),
    );

  return { estimated: each((s) => s.estimated), published: each((s) => s.series) };
}

/** By device id, its estimated series (ADR 17); none while capabilities cannot be read. */
export async function estimatedSeries(
  core: Readonly<Pick<Core, "capabilities">>,
): Promise<Record<string, readonly string[]>> {
  return (await seriesSupport(core)).estimated;
}

/** A stored series' first and last stored instant, in ms (ADR 22). */
export interface Stored {
  readonly first: number;
  readonly last: number;
}

/** The series with stored history by `device/series` (ADR 22); none while the catalog cannot be read. */
export async function storedSeries(
  core: Readonly<Pick<Core, "series">>,
): Promise<ReadonlyMap<string, Stored>> {
  const found = new Map<string, Stored>();

  try {
    const catalog = await core.series();

    if ("problem" in catalog) return found;

    for (const device of catalog)
      for (const stored of device.series)
        found.set(`${device.id}/${stored.series}`, {
          first: Date.parse(stored.first),
          last: Date.parse(stored.last),
        });
  } catch {
    // An unreachable core, or an answer that is no catalog: no reading links.
    return new Map();
  }

  return found;
}
