<!--
  The inspector's root (ADR 35 *Layout*, #928): the drill-in levels, each choosing the filter.
-->
<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { Button } from "@sunreye/ui/button";
  import type { Action } from "./editor.ts";
  import { LEVELS } from "./level-words.ts";

  let { onact }: { onact: (action: Action) => void } = $props();
</script>

<nav class="flex flex-col">
  {#each LEVELS as [level, label] (level)}
    <Button
      variant="ghost"
      class="justify-between"
      onclick={() => {
        onact(`level.${level}`);
      }}
    >
      {label()}
      <ChevronRight />
    </Button>
  {/each}
</nav>
