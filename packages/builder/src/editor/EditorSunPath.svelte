<!--
  A picked module's or roof face's sun path in Ertrag's inspector (ADR 37 *Sun path*, #1002, stories
  52 and 44 of #911): the sun's path on the 21st of each month with hour lines in the plant's local
  time, the far horizon where the run has one, and the scene's silhouette from the picked place,
  which the engine answers by its id. Without a place, as for a viewer, it shows nothing.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import EditorSunPathChart from "./EditorSunPathChart.svelte";
  import EditorSunPathLegend from "./EditorSunPathLegend.svelte";
  import { sunPathOf } from "./sun-lend.ts";
  import { PLOT, frameOf } from "./sun-chart.ts";
  import { readingAt, type Sample } from "./sun-path.ts";

  let {
    id,
    kind,
    answered,
  }: {
    id: Id;
    kind: "module" | "face";
    /** What the results last answered: the silhouette is asked again with each answer. */
    answered?: unknown;
  } = $props();

  /** Chart units within which the pointer reads a path's sample: a fingertip. */
  const WITHIN = 14;

  const lent = $derived(sunPathOf());
  const sun = $derived(lent?.sun);
  const paths = $derived(sun?.paths);
  const horizon = $derived(lent?.horizon);
  const frame = $derived(frameOf(paths));

  const silhouette = $derived.by(() => {
    void answered;

    return sun?.silhouette(id);
  });

  let marked = $state.raw<Sample>();

  const reading = $derived(
    marked === undefined ? undefined : readingAt({ silhouette, horizon }, marked),
  );

  const per = $derived({
    azimuth: (frame.east - frame.west) / PLOT.width,
    elevation: frame.top / PLOT.height,
  });
</script>

{#if sun !== undefined && paths !== undefined}
  <section class="flex flex-col gap-2 px-1" aria-label={m.editor_sunpath_title()}>
    <div class="flex items-baseline justify-between gap-2">
      <h3 class="text-sm font-medium">{m.editor_sunpath_title()}</h3>
      <span class="text-xs text-muted-foreground">
        {kind === "module" ? m.editor_sunpath_module() : m.editor_sunpath_face()}
      </span>
    </div>
    <EditorSunPathChart
      {paths}
      {frame}
      {silhouette}
      {horizon}
      {marked}
      onmark={(sample) => {
        marked = sample;
      }}
      near={(azimuth, elevation) => sun.nearest(azimuth, elevation, per, WITHIN)}
      along={(from, key) => sun.along(from, key)}
    />
    <EditorSunPathLegend {reading} horizon={horizon !== undefined} />
  </section>
{/if}
