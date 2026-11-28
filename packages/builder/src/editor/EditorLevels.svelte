<!--
  The inspector's root (ADR 35 *Layout*, #928, #941): the drill-in levels, each choosing the
  filter, as the drill-in's rows on one surface.
-->
<script lang="ts">
  import * as Item from "@sunreye/ui/item";
  import DrillRow from "../components/drill-in/drill-row.svelte";
  import type { Action } from "./editor.ts";
  import { LEVEL_ICONS, LEVELS } from "./level-words.ts";

  let { onact }: { onact: (action: Action) => void } = $props();
</script>

<nav class="overflow-hidden rounded-lg ring-1 ring-border/60">
  <Item.Group class="gap-0 divide-y divide-border/60">
    {#each LEVELS as [level, label] (level)}
      <DrillRow
        group={{ id: level, label: label(), icon: LEVEL_ICONS[level] }}
        onclick={() => {
          onact(`level.${level}`);
        }}
      />
    {/each}
  </Item.Group>
</nav>
