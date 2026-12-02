<!--
  The loss chains of a year (ADR 17, #1000): the plant's, and each inverter's and micro-inverter's
  that has one, picked by a chip.
-->
<script lang="ts">
  import type { Chain, YearResults } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import type { PlantDevice } from "./equipment-adding.ts";
  import EditorLossChain from "./EditorLossChain.svelte";

  let { answer, plant }: { answer: YearResults; plant: readonly PlantDevice[] } = $props();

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

  const chains = $derived(chainsOf(answer));
  let picked = $state("plant");
  const chain = $derived((chains.find(([key]) => key === picked) ?? chains[0])?.[2]);
</script>

<section class="flex flex-col gap-2" aria-label={m.editor_ertrag_chain()}>
  <h3 class="text-sm font-medium">{m.editor_ertrag_chain()}</h3>
  {#if chains.length > 1}
    <!-- Native radios: any number of inverters wraps at phone width, arrows move between. -->
    <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label={m.editor_ertrag_chain()}>
      {#each chains as [key, name] (key)}
        <label
          class="cursor-pointer rounded-full border px-2.5 py-1 text-xs has-checked:border-foreground has-checked:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring"
        >
          <input class="sr-only" type="radio" name="ertrag-chain" value={key} bind:group={picked} />
          {name}
        </label>
      {/each}
    </div>
  {/if}
  {#if chain !== undefined}
    <EditorLossChain {chain} />
  {/if}
</section>
