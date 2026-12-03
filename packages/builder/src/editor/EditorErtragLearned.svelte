<!--
  The learned correction of each MPPT input on the Ertrag level (ADR 35 *Ertrag's pages*, #1028),
  only where it is not 1.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import { changed, type Learned } from "./corrected.ts";
  import type { PlantDevice } from "./equipment-adding.ts";
  import { shownNumber } from "./numbers.ts";

  let { learned, plant }: { learned: readonly Learned[]; plant: readonly PlantDevice[] } = $props();

  const corrections = $derived(changed(learned));

  const inverterOf = (device: number): string =>
    plant.find(({ id }) => id === device)?.name ?? String(device);
</script>

{#if corrections.length > 0}
  <h4 class="pt-1 text-xs font-medium text-muted-foreground">{m.editor_ertrag_learned()}</h4>
  <ul class="flex flex-col gap-1 text-xs text-muted-foreground">
    {#each corrections as { device, input, factor } (`${device}.${input}`)}
      <li class="flex items-baseline justify-between gap-2">
        <span class="min-w-0 truncate">
          {m.editor_ertrag_input({ inverter: inverterOf(device), input })}
        </span>
        <span class="tabular-nums">
          {m.editor_ertrag_factor({ factor: shownNumber(factor, 2) })}
        </span>
      </li>
    {/each}
  </ul>
{/if}
