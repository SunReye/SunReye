<!--
  "My house is here" while the aerial image shows and no building stands (ADR 33): it waits for the
  next click on the image, saying so. It stands in the canvas's bottom zones (ADR 35 *Zones*).
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";

  let {
    placing = $bindable(),
  }: {
    /** The next click on the canvas is the house's place. */
    placing: boolean;
  } = $props();
</script>

<div class="flex flex-col items-end gap-1.5">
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
