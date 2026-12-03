<!--
  The plant's strings on the Ertrag level (ADR 35 *Ertrag's pages*, #1028): each with its colour and
  the year's energy it made, and under them each MPPT input's learned correction, only where it is
  not 1. It edits nothing.
-->
<script lang="ts">
  import type { YearResults } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import type { Learned } from "./corrected.ts";
  import type { PlantDevice } from "./equipment-adding.ts";
  import type { Named } from "./ertrag-strings.ts";
  import { energyText, shownNumber } from "./numbers.ts";

  let {
    answer,
    strings,
    learned,
    plant,
  }: {
    answer: YearResults;
    strings: readonly Named[];
    learned: readonly Learned[];
    plant: readonly PlantDevice[];
  } = $props();

  const made = $derived(
    strings.flatMap((string) => {
      const year = answer.strings.find(({ id }) => id === string.id);

      return year === undefined ? [] : [{ ...string, energy: year.energy.total }];
    }),
  );

  /** What shows: a factor that rounds to 1 is no correction. */
  const corrections = $derived(
    learned.filter(({ factor }) => shownNumber(factor, 2) !== shownNumber(1, 2)),
  );

  const inverterOf = (device: number): string =>
    plant.find(({ id }) => id === device)?.name ?? String(device);
</script>

{#if made.length > 0 || corrections.length > 0}
  <section class="flex flex-col gap-2" aria-label={m.editor_ertrag_strings()}>
    <h3 class="text-sm font-medium">{m.editor_ertrag_strings()}</h3>
    {#if made.length > 0}
      <ul class="flex flex-col gap-1.5 text-sm">
        {#each made as string (string.id)}
          <li class="flex items-center gap-2">
            <span class="size-3 shrink-0 rounded-full" style:background={string.colour}></span>
            <span class="min-w-0 flex-1 truncate">{string.name}</span>
            <span class="tabular-nums">{energyText(string.energy)}</span>
          </li>
        {/each}
      </ul>
    {/if}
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
  </section>
{/if}
