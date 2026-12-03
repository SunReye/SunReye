<!--
  What stands above the view bar (ADR 35 *Zones*, #1020), only while there is one: Ertrag's docked
  time bar (#1003, #1021), which on a phone is in the view drawer (#1029), or Wire's toolbar and its bar naming the string a drag made (#960, #1023).
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import type { TimeAsked } from "./time.ts";
  import EditorTime from "./EditorTime.svelte";
  import EditorWired from "./EditorWired.svelte";
  import EditorWiring from "./EditorWiring.svelte";
  import { layout } from "./layout.svelte.ts";

  let {
    view,
    onact,
    ontime,
  }: {
    view: View;
    onact: (action: Action) => void;
    ontime: (asked: TimeAsked) => void;
  } = $props();
</script>

<div class="flex min-w-0 flex-col items-center gap-2 *:pointer-events-auto">
  {#if view.time?.docked === true && !layout.phone}
    <EditorTime time={view.time} {ontime} />
  {/if}
  <EditorWiring {view} {onact} />
  <EditorWired {view} {onact} />
</div>
