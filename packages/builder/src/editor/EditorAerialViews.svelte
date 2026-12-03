<!--
  The aerial image's controls in the view bar (ADR 33, #1020): while it shows, the model's opacity
  over it, a slider in a chip, and always the toggle.
-->
<script lang="ts">
  import ImageIcon from "@lucide/svelte/icons/image";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import EditorAerialOpacity from "./EditorAerialOpacity.svelte";
  import type { Underlay } from "./underlay.svelte.ts";

  let { aerial }: { aerial: Underlay } = $props();
</script>

{#if aerial.shown}
  <div
    class="canvas-chip flex h-11 w-28 items-center rounded-md px-3 ring-1 ring-border/60 elevation-1"
  >
    <EditorAerialOpacity {aerial} />
  </div>
{/if}
<Button
  variant="ghost"
  aria-label={m.editor_aerial()}
  aria-pressed={aerial.shown}
  class={["canvas-chip size-11 ring-1 ring-border/60 elevation-1", aerial.shown && "bg-accent"]}
  onclick={aerial.ontoggle}
>
  <ImageIcon />
</Button>
