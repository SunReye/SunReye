<!--
  The zones' lower right (ADR 35 *Zones*, #1020): "My house is here" while the aerial image shows
  (ADR 33), over the irradiance map's legend where the filter in force draws the maps.
-->
<script lang="ts">
  import type { MapNote, Sighted } from "../maps/sight.ts";
  import EditorAerial from "./EditorAerial.svelte";
  import EditorMapLegend from "./EditorMapLegend.svelte";

  let {
    here,
    placing = $bindable(),
    sighted,
    note,
  }: {
    /** Whether "My house is here" is offered. */
    here: boolean;
    /** The next click on a canvas is the house's place. */
    placing: boolean;
    sighted: Sighted | undefined;
    note: MapNote | undefined;
  } = $props();
</script>

<div class="flex min-w-0 flex-col items-end gap-2">
  {#if here}
    <div class="pointer-events-auto"><EditorAerial bind:placing /></div>
  {/if}
  {#if sighted !== undefined}
    <EditorMapLegend {sighted} {note} />
  {/if}
</div>
