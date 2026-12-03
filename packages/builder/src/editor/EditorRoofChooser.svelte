<!--
  A building's roof on its page (ADR 35 *The roof chooser*, #1035): its choices, or "Frei" where
  no ready roof made it, which has none.
-->
<script lang="ts">
  import type { Inspected } from "./picking.ts";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./entries.ts";
  import EditorRoofPicks from "./EditorRoofPicks.svelte";
  import type { Asked } from "./roof-change.ts";

  let {
    one,
    asked,
    onenter,
  }: {
    one: Inspected;
    asked: Asked | undefined;
    onenter: (entry: Entry) => void;
  } = $props();

  const roof = $derived(one.roofing?.roof);
</script>

{#if one.building !== undefined && one.roofing !== undefined}
  <div class="flex flex-col gap-1.5">
    <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_roof_form()}</h3>
    {#if roof === undefined}
      <p class="px-1 text-sm">{m.editor_roof_free()}</p>
    {:else}
      <EditorRoofPicks building={one.building} {roof} {asked} {onenter} />
    {/if}
  </div>
{/if}
