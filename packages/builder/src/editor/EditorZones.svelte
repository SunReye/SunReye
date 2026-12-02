<!--
  The canvas's lower zones (ADR 35 *Zones*, #929): the status line at the lower left, and on a
  phone undo and "+" at the lower right, over them the irradiance map's legend; over them Wire's toolbar while modules are to wire (#960). Over a pulled-up inspector sheet they are not drawn, so
  no two overlays overlap; over a pulled-down one they stand above its peek.
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import type { MapNote, Sighted } from "../maps/sight.ts";
  import EditorMapLegend from "./EditorMapLegend.svelte";
  import EditorPhone from "./EditorPhone.svelte";
  import EditorStatus from "./EditorStatus.svelte";
  import EditorWiring from "./EditorWiring.svelte";
  import { layout, PEEK } from "./layout.svelte.ts";

  let {
    view,
    lower,
    sighted,
    note,
    onact,
  }: {
    view: View;
    /** The irradiance maps, shown by a legend where the filter in force draws them; none where it
     * does not. */
    sighted?: Sighted | undefined;
    note?: MapNote | undefined;
    /** The zones are shown: no pulled-up sheet takes their place. */
    lower: boolean;
    onact: (action: Action) => void;
  } = $props();
</script>

{#if lower}
  <div
    class="pointer-events-none absolute inset-x-3 z-10 flex flex-col items-start gap-2"
    style:bottom="{layout.sheeted ? PEEK + 12 : 12}px"
  >
    <div class="pointer-events-auto max-w-full">
      <EditorWiring {view} {onact} />
    </div>
    {#if sighted !== undefined}
      <div class="pointer-events-none max-w-full">
        <EditorMapLegend {sighted} {note} />
      </div>
    {/if}
    <div class="flex w-full items-end justify-between gap-2 *:pointer-events-auto">
      <EditorStatus {view} />
      {#if layout.phone}
        <EditorPhone {view} {onact} />
      {/if}
    </div>
  </div>
{/if}
