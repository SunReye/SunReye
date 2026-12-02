<!--
  The sun path's chart (ADR 37 *Sun path*, #1002): azimuth across, south at 0, elevation up from the
  horizon. The sun's path on the 21st of each month and an hour line across the months for each
  even local hour; the far horizon as a solid grey ground and the scene's silhouette from the
  picked place as hatching, so a hill reads apart from the own roof. The pointer's sample is
  marked; the legend reads it.
-->
<script lang="ts">
  import type { HorizonProfile, Silhouette } from "@sunreye/scene";
  import { ChartReader, type Move } from "../chart-reading/reader.svelte.ts";
  import { m } from "../paraglide/messages.js";
  import { getLocale } from "../paraglide/runtime.js";
  import { CHART, PLOT, curveOf, hillOf, shadedRuns, xOf, yOf, type Frame } from "./sun-chart.ts";
  import type { Paths, Sample } from "./sun-path.ts";

  let {
    paths,
    frame,
    silhouette,
    horizon,
    marked,
    onmark,
    near,
    along,
  }: {
    paths: Paths;
    frame: Frame;
    silhouette: Silhouette | undefined;
    horizon: HorizonProfile | undefined;
    /** The sample being read; none with none. */
    marked: Sample | undefined;
    onmark: (sample: Sample | undefined) => void;
    /** The sample of a path within reach of a place, in degrees. */
    near: (azimuth: number, elevation: number) => Sample | undefined;
    /** Where a key moves the reading from `from`. */
    along: (from: Sample | null, key: Move) => Sample | undefined;
  } = $props();

  const uid = $props.id();

  const hill = $derived(hillOf(frame, horizon));
  const runs = $derived(shadedRuns(frame, silhouette));

  const compass = new Map<number, () => string>([
    [-180, m.editor_sunpath_north],
    [-90, m.editor_sunpath_east],
    [0, m.editor_sunpath_south],
    [90, m.editor_sunpath_west],
    [180, m.editor_sunpath_north],
  ]);

  /** Gridlines every 30° of azimuth, lettered where a compass point stands. */
  const across = $derived(
    Array.from({ length: (frame.east - frame.west) / 30 + 1 }, (_, k) => frame.west + 30 * k),
  );

  const stride = $derived(frame.top > 70 ? 30 : 10);
  const up = $derived(Array.from({ length: frame.top / stride + 1 }, (_, k) => k * stride));

  const day = $derived(
    new Intl.DateTimeFormat(getLocale(), { day: "numeric", month: "short", timeZone: "UTC" }),
  );

  /** The highest and lowest path, which carry their date. */
  const named = $derived.by(() => {
    const peaks = paths.months.flatMap(({ month, points }) => {
      const at = points.toSorted((a, b) => b.elevation - a.elevation)[0];

      return at === undefined ? [] : [{ month, at }];
    });

    const byHeight = peaks.toSorted((a, b) => b.at.elevation - a.at.elevation);

    return [byHeight[0], byHeight.at(-1)].flatMap((one) => (one === undefined ? [] : [one]));
  });

  /** An even hour's line is lettered at its highest sun, above the summer path. */
  const lettered = $derived(
    paths.hours
      .filter(({ hour }) => hour % 2 === 0)
      .flatMap(({ hour, points }) => {
        const low = points.reduce((one, point) => (point.elevation > one.elevation ? point : one));

        return [{ hour, low }];
      }),
  );

  /** On the one pointer reading (ADR 21): the sample of a path under the pointer, or a key's. */
  const reading = new ChartReader<Sample | undefined>(
    () => ({
      over: (x, y) =>
        near(
          frame.west + ((x * CHART.width - PLOT.left) / PLOT.width) * (frame.east - frame.west),
          (1 - (y * CHART.height - PLOT.top) / PLOT.height) * frame.top,
        ),
      band: (sample) => (sample === undefined ? -1 : sample.month * 2000 + sample.minutes),
      step: (from, key) => along(from ?? null, key),
    }),
    {
      store: {
        get: () => marked ?? null,
        set: (sample) => {
          onmark(sample ?? undefined);
        },
      },
    },
  );
</script>

<!-- Up and down stays the sheet's scroll. The legend under it reads the place. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  role="application"
  aria-roledescription={m.editor_sunpath_title()}
  aria-label={m.editor_sunpath_label()}
  tabindex="0"
  class="touch-pan-y select-none"
  {...reading.on}
>
  <svg viewBox="0 0 {CHART.width} {CHART.height}" class="block w-full" aria-hidden="true">
    <defs>
      <pattern
        id="hatch-{uid}"
        width="4"
        height="4"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="4" height="4" class="fill-chart-4/15" />
        <line x1="0" y1="0" x2="0" y2="4" stroke-width="1.5" class="stroke-chart-4" />
      </pattern>
      <clipPath id="plot-{uid}">
        <rect x={PLOT.left} y={PLOT.top} width={PLOT.width} height={PLOT.height} />
      </clipPath>
    </defs>

    {#each across as azimuth (azimuth)}
      <line
        x1={xOf(frame, azimuth)}
        x2={xOf(frame, azimuth)}
        y1={PLOT.top}
        y2={PLOT.top + PLOT.height}
        class="stroke-border"
        stroke-width="0.5"
      />
      {@const letter = compass.get(azimuth)}
      {#if letter !== undefined}
        <text
          x={xOf(frame, azimuth)}
          y={CHART.height - 6}
          text-anchor="middle"
          class="fill-muted-foreground text-[10px]"
        >
          {letter()}
        </text>
      {/if}
    {/each}
    {#each up as elevation (elevation)}
      <line
        x1={PLOT.left}
        x2={PLOT.left + PLOT.width}
        y1={yOf(frame, elevation)}
        y2={yOf(frame, elevation)}
        class="stroke-border"
        stroke-width="0.5"
      />
      <text
        x={PLOT.left - 4}
        y={yOf(frame, elevation) + 3}
        text-anchor="end"
        class="fill-muted-foreground text-[10px]"
      >
        {elevation}°
      </text>
    {/each}

    <g clip-path="url(#plot-{uid})">
      {#if hill !== ""}
        <path d={hill} class="fill-muted-foreground/30 stroke-muted-foreground" stroke-width="1" />
      {/if}
      {#each runs as { x, y, width, height, share }, at (at)}
        <rect
          {x}
          {y}
          {width}
          {height}
          fill="url(#hatch-{uid})"
          opacity={0.4 + (0.6 * share) / 100}
        />
      {/each}
      {#each paths.hours as { hour, points } (hour)}
        <path
          d={curveOf(frame, points)}
          fill="none"
          class="stroke-muted-foreground"
          stroke-width="0.75"
          stroke-dasharray="2 2"
        />
      {/each}
      {#each paths.months as { month, points } (month)}
        <path
          d={curveOf(frame, points)}
          fill="none"
          class="stroke-foreground"
          stroke-width={named.some((one) => one.month === month) ? 1.5 : 0.75}
        />
      {/each}
    </g>

    {#each lettered as { hour, low } (hour)}
      <text
        x={xOf(frame, low.azimuth)}
        y={yOf(frame, low.elevation) - 3}
        text-anchor="middle"
        class="fill-muted-foreground stroke-background text-[8px] [paint-order:stroke]"
        stroke-width="3"
      >
        {hour}
      </text>
    {/each}
    {#each named as { month, at } (month)}
      <text
        x={xOf(frame, at.azimuth)}
        y={yOf(frame, at.elevation) - 4}
        text-anchor="middle"
        class="fill-foreground stroke-background text-[9px] font-medium [paint-order:stroke]"
        stroke-width="3"
      >
        {day.format(Date.UTC(2026, month, 21))}
      </text>
    {/each}

    {#if marked !== undefined}
      <circle
        cx={xOf(frame, marked.azimuth)}
        cy={yOf(frame, marked.elevation)}
        r="4"
        class="fill-primary stroke-background"
        stroke-width="1.5"
      />
    {/if}
  </svg>
</div>
