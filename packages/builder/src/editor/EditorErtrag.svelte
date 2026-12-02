<!--
  The Ertrag level's page (ADR 31, ADR 37, #1000): the page's results as they stand, marked
  "veraltet" while edits have come since, "wird berechnet" before the first answer, or the host's
  note where it has no run; then the modules' loss legend and the loss chain of the plant and of
  each inverter. It edits nothing.
-->
<script lang="ts">
  import type { State } from "../results/service.ts";
  import type { PlantDevice } from "./equipment-adding.ts";
  import EditorErtragChains from "./EditorErtragChains.svelte";
  import EditorErtragLegend from "./EditorErtragLegend.svelte";
  import EditorErtragStatus from "./EditorErtragStatus.svelte";

  let {
    results,
    plant = [],
  }: {
    results: Omit<State, "maps"> | undefined;
    /** The plant's devices: an inverter's chain is offered under its name. */
    plant?: readonly PlantDevice[];
  } = $props();

  const year = $derived(results?.year);
  const answer = $derived(year === undefined || "refused" in year.answer ? undefined : year.answer);
</script>

<EditorErtragStatus {results} />
{#if answer !== undefined}
  <div class={["flex flex-col gap-4 px-1", year?.stale === true && "opacity-60"]}>
    <EditorErtragLegend modules={answer.modules} />
    <EditorErtragChains {answer} {plant} />
  </div>
{/if}
