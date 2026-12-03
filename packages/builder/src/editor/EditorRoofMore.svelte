<!--
  The roofs behind "Weitere Dachformen" (ADR 35 *The roof chooser*, #1035): folded away unless the
  person opened them or the roof in force is one of them.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import type { ReadyRoof } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import EditorRoofTiles from "./EditorRoofTiles.svelte";
  import { OTHERS } from "./roof-choices.ts";

  let { roof, onpick }: { roof: ReadyRoof; onpick: (roof: ReadyRoof) => void } = $props();

  let opened = $state<boolean>();

  const more = $derived(opened ?? OTHERS.some((each) => each === roof));
</script>

<Button
  variant="ghost"
  size="sm"
  class="self-start"
  aria-expanded={more}
  onclick={() => {
    opened = !more;
  }}
>
  {m.editor_roof_more()}
  <ChevronDown class={more ? "rotate-180" : undefined} />
</Button>
{#if more}
  <EditorRoofTiles label={m.editor_roof_more()} roofs={OTHERS} {roof} {onpick} />
{/if}
