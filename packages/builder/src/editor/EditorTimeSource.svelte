<!--
  Over the docked time slider, or under it in a phone's view drawer (ADR 35 *Time slider*, #1003,
  #1021, #1040): where the strings' production
  at its instant comes from, and whether it is still computed. The sun's popover tells none.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { TimeShown } from "./time.ts";

  let { time }: { time: Pick<TimeShown, "source" | "computing"> } = $props();

  const SOURCES = {
    measured: m.editor_time_measured,
    forecast: m.editor_time_forecast,
    clear: m.editor_time_clear,
  } as const;
</script>

{#if time.source !== undefined}
  <p class="flex gap-1.5 truncate px-1 text-xs text-muted-foreground" aria-live="polite">
    <span>{SOURCES[time.source]()}</span>
    {#if time.computing}
      <span>{m.editor_time_computing()}</span>
    {/if}
  </p>
{/if}
