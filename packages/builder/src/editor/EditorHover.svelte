<!--
  What a click would pick where it is another level's (ADR 31 *Hover*, #1018): its name in a chip
  beside the pointer, where the mouse came onto it.
-->
<script lang="ts">
  import type { Hovered } from "./picking.ts";
  import { objectWords } from "./row-words.ts";

  let { hover }: { hover: Hovered } = $props();
</script>

<div
  role="status"
  class="canvas-chip pointer-events-none absolute rounded px-1.5 py-0.5 text-xs ring-1 ring-border/60"
  style:left="{hover.at[0] + 16}px"
  style:top="{hover.at[1] - 28}px"
>
  {objectWords(hover)}
</div>
