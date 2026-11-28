<!--
  The canvas's lower zones (ADR 35 *Zones*, #929): the status line at the lower left, and on a
  phone undo and "+" at the lower right. Over a pulled-up inspector sheet they are not drawn, so
  no two overlays overlap; over a pulled-down one they stand above its peek.
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import EditorPhone from "./EditorPhone.svelte";
  import EditorStatus from "./EditorStatus.svelte";
  import { layout, PEEK } from "./layout.svelte.ts";

  let {
    view,
    lower,
    onact,
  }: {
    view: View;
    /** The zones are shown: no pulled-up sheet takes their place. */
    lower: boolean;
    onact: (action: Action) => void;
  } = $props();
</script>

{#if lower}
  <div
    class="pointer-events-none absolute inset-x-3 z-10 flex items-end justify-between gap-2 *:pointer-events-auto"
    style:bottom="{layout.sheeted ? PEEK + 12 : 12}px"
  >
    <EditorStatus {view} />
    {#if layout.phone}
      <EditorPhone {view} {onact} />
    {/if}
  </div>
{/if}
