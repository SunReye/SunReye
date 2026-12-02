<!--
  The sun path's legend (ADR 37 *Sun path*, ADR 21, #1002): what each mark of the chart is, and
  under the pointer the month and local time of the sun's sample and whether it is free, behind
  the scene, under the horizon or behind the place's own plane. No tooltip.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import { getLocale } from "../paraglide/runtime.js";
  import type { SunReading } from "./sun-path.ts";

  let { reading, horizon }: { reading: SunReading | undefined; horizon: boolean } = $props();

  const months = $derived(
    new Intl.DateTimeFormat(getLocale(), { month: "short", timeZone: "UTC" }),
  );

  const states = $derived({
    free: m.editor_sunpath_free(),
    scene: m.editor_sunpath_scene(),
    horizon: m.editor_sunpath_horizon(),
    behind: m.editor_sunpath_behind(),
  });

  const textOf = ({ month, minutes, state, share }: SunReading): string =>
    m.editor_sunpath_reading({
      month: months.format(Date.UTC(2026, month, 21)),
      time: `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`,
      state:
        state === "scene" && share !== undefined && share < 100
          ? m.editor_sunpath_scene_part({ share })
          : states[state],
    });
</script>

<div class="flex flex-col gap-1.5 text-xs">
  <p class="min-h-4 tabular-nums" aria-live="polite" data-testid="sun-reading">
    {#if reading === undefined}
      <span class="text-muted-foreground">{m.editor_sunpath_hint()}</span>
    {:else}
      {textOf(reading)}
    {/if}
  </p>
  <ul class="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
    <li class="flex items-center gap-1.5">
      <span class="h-0 w-4 border-t border-foreground" aria-hidden="true"></span>
      {m.editor_sunpath_key_paths()}
    </li>
    <li class="flex items-center gap-1.5">
      <span class="h-0 w-4 border-t border-dashed border-muted-foreground" aria-hidden="true"
      ></span>
      {m.editor_sunpath_key_hours()}
    </li>
    {#if horizon}
      <li class="flex items-center gap-1.5">
        <span
          class="size-3 rounded-sm bg-muted-foreground/30 ring-1 ring-muted-foreground"
          aria-hidden="true"
        ></span>
        {m.editor_sunpath_key_horizon()}
      </li>
    {/if}
    <li class="flex items-center gap-1.5">
      <span
        class="size-3 rounded-sm bg-chart-4/15 bg-[repeating-linear-gradient(45deg,var(--chart-4)_0_1.5px,transparent_1.5px_4px)] ring-1 ring-chart-4"
        aria-hidden="true"
      ></span>
      {m.editor_sunpath_key_scene()}
    </li>
  </ul>
</div>
