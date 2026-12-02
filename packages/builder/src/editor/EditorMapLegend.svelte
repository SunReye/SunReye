<!--
  The irradiance map's legend (ADR 37 *Colour scale*, ADR 21, #1001): the ramp from 0 to the scene's
  best sample in kWh/m² a year, and under the pointer the sample's value and its share of the best
  spot; no tooltip. Where there is no map to read, a note says why: no location, with a link to
  where it is set, or the typical year still being made. Stale maps are marked "veraltet".
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import { getLocale } from "../paraglide/runtime.js";
  import { RAMP_CSS } from "./ramp.ts";
  import type { MapNote, Sighted } from "../maps/sight.ts";

  let { sighted, note }: { sighted: Sighted; note?: MapNote | undefined } = $props();

  const bar = `linear-gradient(to right, ${RAMP_CSS})`;
  const whole = $derived(new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 }));

  /** There is a sample to read: a scene with no roof draws no legend. */
  const readable = $derived(sighted.scale.max > 0);
  const reading = $derived(sighted.reading);
</script>

{#if sighted.maps === undefined}
  <div
    role="status"
    class="canvas-chip w-60 max-w-full rounded-md px-2.5 py-2 text-xs ring-1 ring-border/60"
  >
    {#if note?.kind === "location"}
      {m.editor_map_location()}
      <a class="font-medium underline underline-offset-2" href={note.href}>
        {m.editor_map_location_link()}
      </a>
    {:else if note?.kind === "archive"}
      {m.editor_map_archive()}
    {:else}
      {m.editor_map_pending()}
    {/if}
  </div>
{:else if readable}
  <div
    role="group"
    aria-label="{m.editor_map_title()}, {m.editor_map_unit()}"
    class="canvas-chip flex w-60 max-w-full flex-col gap-1.5 rounded-md px-2.5 py-2 text-xs ring-1 ring-border/60"
  >
    <div class="flex items-baseline justify-between gap-2">
      <span class="font-medium">{m.editor_map_title()}, {m.editor_map_unit()}</span>
      {#if sighted.stale}
        <span class="text-muted-foreground">{m.editor_map_stale()}</span>
      {/if}
    </div>
    <div class="relative">
      <div class="h-2 rounded-full ring-1 ring-foreground/25" style:background-image={bar}></div>
      {#if reading !== undefined}
        <span
          class="absolute -top-0.5 h-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-1 ring-background"
          style:left="{Math.min(1, Math.max(0, reading.share)) * 100}%"
          aria-hidden="true"
        ></span>
      {/if}
    </div>
    <div class="flex justify-between text-muted-foreground tabular-nums">
      <span>0</span>
      <span>{whole.format(sighted.scale.max)}</span>
    </div>
    <p class="min-h-4 tabular-nums" data-testid="map-reading">
      {#if reading === undefined}
        <span class="text-muted-foreground">{m.editor_map_hint()}</span>
      {:else}
        {m.editor_map_reading({
          value: whole.format(reading.value),
          share: whole.format(reading.share * 100),
        })}
      {/if}
    </p>
  </div>
{/if}
