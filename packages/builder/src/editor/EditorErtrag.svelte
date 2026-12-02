<!--
  The Ertrag level's page (ADR 31, ADR 37, #1000): the page's results as they stand, marked
  "veraltet" while edits have come since, "wird berechnet" before the first answer, or the host's
  note where it has no run; then the modules' loss legend and the loss chain of the plant and of
  each inverter. It edits nothing.
-->
<script lang="ts">
  import type { Chain, YearResults } from "@sunreye/scene";
  import type { State } from "../results/service.ts";
  import { m } from "../paraglide/messages.js";
  import type { PlantDevice } from "./equipment-adding.ts";
  import EditorErtragLegend from "./EditorErtragLegend.svelte";
  import EditorLossChain from "./EditorLossChain.svelte";
  import { ertragNoteOf } from "./ertrag-note.ts";

  let {
    results,
    plant = [],
  }: {
    results: Omit<State, "maps"> | undefined;
    /** The plant's devices: an inverter's chain is offered under its name. */
    plant?: readonly PlantDevice[];
  } = $props();

  /** Why the host has no run, in its words: no location, the typical year still made. */
  const note = $derived(ertragNoteOf());
  const year = $derived(results?.year);
  const answer = $derived(year === undefined || "refused" in year.answer ? undefined : year.answer);

  /** Each chain offered, the plant's first, by a key and its name. */
  function chainsOf(ran: YearResults): readonly (readonly [string, string, Chain])[] {
    const named = new Map(plant.map(({ id, name }) => [id, name]));

    return [
      ["plant", m.editor_ertrag_plant(), ran.chain],
      ...ran.inverters.map(
        ({ device, chain }) =>
          [
            `inverter.${device}`,
            m.editor_ertrag_inverter({ name: named.get(device) ?? String(device) }),
            chain,
          ] as const,
      ),
      ...ran.microInverters.flatMap(({ id, chain }, at) =>
        chain === undefined || chain === null
          ? []
          : [[`micro.${id}`, m.editor_ertrag_micro({ number: at + 1 }), chain] as const],
      ),
    ];
  }

  const chains = $derived(answer === undefined ? [] : chainsOf(answer));
  let picked = $state("plant");
  const chain = $derived((chains.find(([key]) => key === picked) ?? chains[0])?.[2]);
</script>

{#if results?.failed !== undefined}
  <p class="px-1 text-sm text-destructive" role="alert">{m.editor_ertrag_failed()}</p>
{:else if year === undefined && note !== undefined}
  <p class="px-1 text-sm text-muted-foreground">{note}</p>
{:else if year === undefined}
  <p class="px-1 text-sm text-muted-foreground" role="status">{m.editor_ertrag_computing()}</p>
{:else if year.stale}
  <p class="px-1 text-sm text-muted-foreground" role="status">{m.editor_ertrag_stale()}</p>
{/if}
{#if year !== undefined && "refused" in year.answer}
  <p class="px-1 text-sm text-muted-foreground">{m.editor_ertrag_refused()}</p>
{/if}
<!-- #1001: the map's legend and note go here. -->
{#if answer !== undefined}
  <div class={["flex flex-col gap-4 px-1", year?.stale === true && "opacity-60"]}>
    <EditorErtragLegend modules={answer.modules} />
    <section class="flex flex-col gap-2" aria-label={m.editor_ertrag_chain()}>
      <h3 class="text-sm font-medium">{m.editor_ertrag_chain()}</h3>
      {#if chains.length > 1}
        <!-- Native radios: any number of inverters wraps at phone width, arrows move between. -->
        <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label={m.editor_ertrag_chain()}>
          {#each chains as [key, name] (key)}
            <label
              class="cursor-pointer rounded-full border px-2.5 py-1 text-xs has-checked:border-foreground has-checked:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input
                class="sr-only"
                type="radio"
                name="ertrag-chain"
                value={key}
                bind:group={picked}
              />
              {name}
            </label>
          {/each}
        </div>
      {/if}
      {#if chain !== undefined}
        <EditorLossChain {chain} />
      {/if}
    </section>
  </div>
{/if}
