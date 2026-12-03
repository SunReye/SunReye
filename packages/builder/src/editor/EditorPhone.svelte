<!--
  A phone's own button on the canvas (ADR 35 *Layout*, #929, #1029): undo, at the lower right. There
  is no "+": the lists' "＋" and the long press add, and redo is in Save's popover.
-->
<script lang="ts">
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";

  let { onact }: { onact: (action: Action) => void } = $props();
</script>

<div class="canvas-chip ml-auto flex rounded-md p-0.5 ring-1 ring-border/60 elevation-1">
  <Button
    variant="ghost"
    size="icon-lg"
    aria-label={m.builder_undo()}
    onclick={() => {
      onact("undo");
    }}
  >
    <Undo2 />
  </Button>
</div>
