<!--
  The AC circuits on the Strings level (ADR 34, #972), beside the strings and laid out as they are:
  a circuit added; each with its colour and count of micro-inverters, the one picked with its name
  and its deletion, each one undo step; a last row that counts the micro-inverters on no circuit
  and selects them. Beside each, one line for each limit it is over (#973). Shown only where the
  plant has micro-inverters or circuits.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "../paraglide/messages.js";
  import EditorChecks from "./EditorChecks.svelte";
  import type { Action, Entry } from "./editor.ts";
  import type { Wiring } from "./strings.ts";

  let {
    wiring,
    onact,
    onenter,
    onselect,
  }: {
    wiring: Wiring;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    /** A circuit's row clicked: it is picked, or let go. */
    onselect: (id: Id) => void;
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
      <div class="flex flex-col">
        <Button
          variant="ghost"
          size="sm"
          class="justify-start gap-2"
          aria-expanded={wiring.picked === circuit.id}
          onclick={() => {
            onselect(circuit.id);
          }}
        >
          <span class="size-3 shrink-0 rounded-full" style:background={circuit.colour}></span>
          <span class="truncate">{circuit.values.name}</span>
          <span class="ml-auto text-muted-foreground tabular-nums">
            {m.editor_circuit_micro_inverters({ count: circuit.count })}
          </span>
        </Button>
        <EditorChecks checks={circuit.checks} {wiring} />
        {#if wiring.picked === circuit.id}
          <div class="flex flex-col gap-1 py-1 pl-5">
            <Input
              aria-label={m.editor_string_name()}
              maxlength={80}
              value={circuit.values.name}
              onchange={(event) => {
                onenter({ ids: [circuit.id], property: "name", value: event.currentTarget.value });
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              class="justify-start text-destructive"
              onclick={() => {
                onenter({ deleteAcCircuit: circuit.id });
              }}
            >
              <Trash2 />
              {m.editor_string_delete({ name: circuit.values.name })}
            </Button>
          </div>
        {/if}
      </div>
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
