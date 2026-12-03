<!--
  The 3D camera's presets as buttons, in a phone's view drawer (ADR 32, #1029): each flies the
  camera to its view.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { PRESETS } from "./presets.ts";
  import type { Asked } from "./views.ts";

  let { onlook }: { onlook: (asked: Asked) => void } = $props();
</script>

<div class="flex flex-wrap gap-1.5">
  {#each PRESETS as [asked, label] (asked)}
    <Button
      variant="outline"
      size="sm"
      onclick={() => {
        onlook(asked);
      }}
    >
      {label()}
    </Button>
  {/each}
</div>
