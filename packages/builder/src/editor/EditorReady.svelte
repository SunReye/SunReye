<!--
  A list of ready shapes to add (ADR 35 *Ready shapes*, #928): the Buildings level's ready roofs,
  each placed in the first free place, or the ready dormers for the one sloped roof face selected,
  placed in its middle. What each made is selected.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { READY_WORDS } from "./ready-words.ts";
  import { DORMER_ACTIONS, ROOF_ACTIONS } from "./ready.ts";

  let { kind, onact }: { kind: "roof" | "dormer"; onact: (action: Action) => void } = $props();

  const label = $derived(kind === "roof" ? m.editor_add_roof() : m.editor_add_dormer());
  const items = $derived(kind === "roof" ? ROOF_ACTIONS : DORMER_ACTIONS);
</script>

<section class="flex flex-col gap-1" aria-label={label}>
  <h3 class="text-sm font-medium">{label}</h3>
  {#each items as item (item)}
    <Button
      variant="ghost"
      size="sm"
      class="justify-start"
      onclick={() => {
        onact(item);
      }}
    >
      {READY_WORDS[item]()}
    </Button>
  {/each}
</section>
