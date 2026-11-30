<!--
  Wire's toolbar (ADR 35 *Wiring a selection*, #960, #972): while modules are to wire it says how
  many and offers each string, the one the Strings level picked first, a new string, unwiring and
  dropping them, each as the menu does; while micro-inverters are, each AC circuit and a new one
  instead. One of them is the primary: the row picked, else the new one. One row that never
  wraps: what does not fit scrolls.
-->
<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { wireInto } from "./wire-actions.ts";

  let { view, onact }: { view: View; onact: (action: Action) => void } = $props();

  const count = $derived(view.toWire?.length ?? 0);
  const micro = $derived(view.toWireKind === "microInverter");

  /** The strings, or the circuits for micro-inverters, each by its name and colour. */
  const rows = $derived(
    micro
      ? (view.wiring?.circuits ?? []).map(({ id, values, colour }) => ({
          id,
          name: values.name,
          colour,
        }))
      : (view.wiring?.strings ?? []).map(({ id, values, colour }) => ({
          id,
          name: values.name,
          colour,
        })),
  );

  const selected = $derived(
    micro ? m.editor_wire_selected_micro_inverters({ count }) : m.editor_wire_selected({ count }),
  );

  const fresh = $derived(micro ? m.editor_wire_new_circuit() : m.editor_wire_new());

  /** What one tap most likely means: into the row picked, else into a new one. */
  const primary = $derived(rows.find(({ id }) => id === view.wiring?.picked)?.id ?? "new");

  /** Every row, the one picked first. */
  const ordered = $derived(
    rows.toSorted((a, b) => Number(b.id === primary) - Number(a.id === primary)),
  );
</script>

{#if count > 0}
  <div
    role="toolbar"
    aria-label={m.editor_wire()}
    class="canvas-chip no-scrollbar flex h-11 max-w-full items-center gap-1 overflow-x-auto rounded-md px-2 text-sm whitespace-nowrap ring-1 ring-border/60 elevation-1"
  >
    <span role="status" class="shrink-0 px-1 tabular-nums">
      {selected}
    </span>
    {#each ordered as row (row.id)}
      <Button
        variant={row.id === primary ? "default" : "ghost"}
        size="sm"
        class="shrink-0 gap-2"
        onclick={() => {
          onact(wireInto(row.id));
        }}
      >
        <span class="size-3 shrink-0 rounded-full" style:background={row.colour}></span>
        {m.editor_wire_into({ name: row.name })}
      </Button>
    {/each}
    <Button
      variant={primary === "new" ? "default" : "ghost"}
      size="sm"
      class="shrink-0"
      onclick={() => {
        onact("wire.new");
      }}
    >
      {fresh}
    </Button>
    <Button
      variant="ghost"
      size="sm"
      class="shrink-0"
      onclick={() => {
        onact("wire.unwire");
      }}
    >
      {m.editor_wire_unwire()}
    </Button>
    <Button
      variant="ghost"
      size="icon-sm"
      class="shrink-0"
      aria-label={m.editor_wire_drop()}
      title={m.editor_wire_drop()}
      onclick={() => {
        onact("wire.drop");
      }}
    >
      <X />
    </Button>
  </div>
{/if}
