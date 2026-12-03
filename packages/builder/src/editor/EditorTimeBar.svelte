<!--
  Ertrag's docked time bar (ADR 35 *Time slider*, *Zones*, #1003, #1040): the time slider in a bar
  of the view bar's height and surface, and over it, in a caption, where the strings' production at
  its instant comes from; a line under the slider would make the bar taller than the view bar.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import EditorChipBar from "./EditorChipBar.svelte";
  import EditorTime from "./EditorTime.svelte";
  import EditorTimeSource from "./EditorTimeSource.svelte";
  import type { TimeAsked, TimeShown } from "./time.ts";

  let { time, ontime }: { time: TimeShown; ontime: (asked: TimeAsked) => void } = $props();
</script>

{#snippet slider()}
  <EditorTime {time} {ontime} />
{/snippet}

{#if time.source !== undefined}
  <div class="canvas-chip max-w-full rounded px-1 py-0.5">
    <EditorTimeSource {time} />
  </div>
{/if}
<EditorChipBar label={m.editor_time_bar()} groups={[slider]} />
