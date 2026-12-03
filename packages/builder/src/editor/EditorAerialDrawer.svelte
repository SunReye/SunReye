<!--
  The aerial image's controls in the phone's view drawer (ADR 33, #1029): the toggle, and while the
  image shows the model's opacity over it.
-->
<script lang="ts">
  import ImageIcon from "@lucide/svelte/icons/image";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import EditorAerialOpacity from "./EditorAerialOpacity.svelte";
  import type { Underlay } from "./underlay.svelte.ts";

  let { aerial }: { aerial: Underlay } = $props();
</script>

<Button
  variant="outline"
  size="sm"
  class={["justify-start", aerial.shown && "bg-accent"]}
  aria-label={m.editor_aerial()}
  aria-pressed={aerial.shown}
  onclick={aerial.ontoggle}
>
  <ImageIcon />
  {m.editor_aerial()}
</Button>
{#if aerial.shown}
  <div class="flex min-h-11 items-center px-1">
    <EditorAerialOpacity {aerial} />
  </div>
{/if}
