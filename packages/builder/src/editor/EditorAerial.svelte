<!--
  What lies over a canvas while the aerial image shows (ADR 33): its credit line along the foot,
  and, while no building stands, "My house is here", which waits for the next click on the image.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";

  let {
    credit,
    here,
    placing = $bindable(),
  }: {
    credit: string;
    /** Whether "My house is here" is offered. */
    here: boolean;
    /** The next click on the canvas is the house's place. */
    placing: boolean;
  } = $props();
</script>

{#if here}
  <div class="absolute top-16 right-3 flex flex-col items-end gap-1.5">
    {#if placing}
      <p class="canvas-chip rounded-md px-3 py-2 text-sm ring-1 ring-border/60 elevation-1">
        {m.editor_aerial_placing()}
      </p>
    {/if}
    <Button
      variant="ghost"
      class="canvas-chip h-11 ring-1 ring-border/60 elevation-1"
      onclick={() => {
        placing = !placing;
      }}
    >
      {placing ? m.editor_aerial_cancel() : m.editor_aerial_here()}
    </Button>
  </div>
{/if}
<p
  class="canvas-chip pointer-events-none absolute bottom-2 left-16 rounded px-2 py-0.5 text-xs opacity-80"
>
  {credit}
</p>
