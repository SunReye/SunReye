<!--
  The AC circuits on the Strings level (ADR 34, #972), beside the strings and listed as they are
  (#1027): a circuit added; each a row with its colour and count of micro-inverters that selects
  it and opens its page, nothing unfolding; a last row that counts the micro-inverters on no
  circuit and selects them. Beside each, one line for each limit it is over (#973). Shown only
  where the plant has micro-inverters or circuits.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "../paraglide/messages.js";
  import EditorChecks from "./EditorChecks.svelte";
  import EditorListRow from "./EditorListRow.svelte";
  import type { Action, Entry } from "./editor.ts";
  import type { Marked } from "./row-groups.ts";
  import type { Wiring } from "./strings.ts";

  let {
    wiring,
    marked,
    onact,
    onenter,
    onselect,
    onhover,
  }: {
    wiring: Wiring;
    /** What Back came from: its row stays marked beside the circuit picked. */
    marked: Marked;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    /** A circuit's row clicked: it is picked, or let go. */
    onselect: (id: Id) => void;
    onhover: (id: Id | undefined) => void;
  } = $props();
</script>

{#if wiring.circuits.length > 0 || wiring.unwiredMicroInverters.length > 0}
  <section class="flex flex-col gap-1" aria-label={m.editor_circuits()}>
    <h3 class="px-1 text-sm font-medium">{m.editor_circuits()}</h3>
    <Button
      variant="outline"
      size="sm"
      class="justify-start"
      onclick={() => {
        onenter({ addAcCircuit: m.editor_circuit_named({ number: wiring.circuits.length + 1 }) });
      }}
    >
      <Plus />
      {m.editor_circuits_add()}
    </Button>
    {#each wiring.circuits as circuit (circuit.id)}
      <EditorListRow
        label={circuit.values.name}
        fact={m.editor_circuit_micro_inverters({ count: circuit.count })}
        dot={circuit.colour}
        marked={wiring.picked === circuit.id || marked.includes(circuit.id)}
        onclick={() => {
          onselect(circuit.id);
        }}
        onhover={(over) => {
          onhover(over ? circuit.id : undefined);
        }}
      />
      <EditorChecks checks={circuit.checks} {wiring} />
    {/each}
    {#if wiring.unwiredMicroInverters.length > 0}
      <Button
        variant="ghost"
        size="sm"
        class="justify-start gap-2"
        onclick={() => {
          onact("wire.unwiredMicroInverters");
        }}
      >
        <span class="size-3 shrink-0 rounded-full bg-muted-foreground"></span>
        {m.editor_wire_unwired_micro_inverters({ count: wiring.unwiredMicroInverters.length })}
      </Button>
      <EditorChecks checks={wiring.unwiredMicroInverterChecks} {wiring} />
    {/if}
  </section>
{/if}
