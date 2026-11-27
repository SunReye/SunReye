<!--
  What a press on a canvas shows over it (#908): Select's box while a Shift-drag draws it, and the
  context menu beside the pointer.
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import EditorMenu from "./EditorMenu.svelte";

  let { view, onact }: { view: View; onact: (action: Action) => void } = $props();
</script>

{#if view.box !== undefined}
  {@const { from, to } = view.box}
  <div
    class="pointer-events-none absolute border border-primary bg-primary/10"
    style:left="{Math.min(from[0], to[0])}px"
    style:top="{Math.min(from[1], to[1])}px"
    style:width="{Math.abs(to[0] - from[0])}px"
    style:height="{Math.abs(to[1] - from[1])}px"
  ></div>
{/if}
{#if view.menu !== undefined}
  <EditorMenu menu={view.menu} {onact} />
{/if}
