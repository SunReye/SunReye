<!--
  The aerial image's group in the view bar (ADR 33, #1020, #1040): its toggle, and while it shows
  the model's opacity over it on a slider beside it.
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
  variant="ghost"
  size="icon"
  aria-label={m.editor_aerial()}
  aria-pressed={aerial.shown}
  class={{ "bg-accent": aerial.shown }}
  onclick={aerial.ontoggle}
>
  <ImageIcon />
</Button>
{#if aerial.shown}
  <div class="flex h-9 w-28 items-center px-2">
    <EditorAerialOpacity {aerial} />
  </div>
{/if}
