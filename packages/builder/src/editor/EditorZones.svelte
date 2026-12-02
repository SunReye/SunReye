<!--
  The canvas's zones (ADR 35 *Zones*, #929): the time slider along the top where the view has one
  (#1003), left of the views' button, and on a phone under it; the status line at the lower left,
  and on a phone undo and "+" at the lower right, over them the irradiance map's legend; over them
  Wire's toolbar while modules are to wire (#960), and after a drag its bar naming the string
  made (#1023). Over a pulled-up inspector sheet the lower ones
  are not drawn, so no two overlays overlap; over a pulled-down one they stand above its peek.
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import type { TimeAsked } from "./time.ts";
  import type { MapNote, Sighted } from "../maps/sight.ts";
  import EditorMapLegend from "./EditorMapLegend.svelte";
  import EditorPhone from "./EditorPhone.svelte";
  import EditorStatus from "./EditorStatus.svelte";
  import EditorTime from "./EditorTime.svelte";
  import EditorWired from "./EditorWired.svelte";
  import EditorWiring from "./EditorWiring.svelte";
  import { layout, PEEK } from "./layout.svelte.ts";

  let {
    view,
    lower,
    sighted,
    note,
    both = false,
    onact,
    ontime,
  }: {
    view: View;
    /** The irradiance maps, shown by a legend where the filter in force draws them; none where it
     * does not. */
    sighted?: Sighted | undefined;
    note?: MapNote | undefined;
    /** The zones are shown: no pulled-up sheet takes their place. */
    lower: boolean;
    /** The Plan and the 3D camera side by side: the slider keeps to the first's top. */
    both?: boolean;
    onact: (action: Action) => void;
    ontime: (asked: TimeAsked) => void;
  } = $props();

  /** Clear of the views' button at the top right: the 3D/2D switch and the menu, on a phone the
   * row under them. */
  const across = $derived.by(() => {
    if (layout.phone) return { top: "64px", right: "12px" };

    return { top: "12px", right: both ? "calc(50% + 68px)" : "13rem" };
  });
</script>

{#if view.time !== undefined}
  <div
    class="pointer-events-none absolute left-3 z-10 flex *:pointer-events-auto"
    style:top={across.top}
    style:right={across.right}
  >
    <EditorTime time={view.time} {ontime} />
  </div>
{/if}

{#if lower}
  <div
    class="pointer-events-none absolute inset-x-3 z-10 flex flex-col items-start gap-2"
    style:bottom="{layout.sheeted ? PEEK + 12 : 12}px"
  >
    <div class="pointer-events-auto max-w-full">
      <EditorWiring {view} {onact} />
      <EditorWired {view} {onact} />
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
