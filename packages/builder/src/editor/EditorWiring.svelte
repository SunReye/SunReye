<!--
  Wire's toolbar (ADR 35 *Wiring a selection*, #960): while modules are to wire it says how many
  and offers each string, the one the Strings level picked first, a new string, unwiring and
  dropping them, each as the menu does. One of them is the primary: the string picked, else the
  new one. One row that never wraps: what does not fit scrolls.
-->
<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { wireInto } from "./wire-actions.ts";

  let { view, onact }: { view: View; onact: (action: Action) => void } = $props();

  const count = $derived(view.toWire?.length ?? 0);

  /** What one tap most likely means: into the string picked, else into a new one. */
  const primary = $derived(view.wiring?.picked ?? "new");

  /** Every string, the one picked first. */
  const strings = $derived(
    (view.wiring?.strings ?? []).toSorted(
      (a, b) => Number(b.id === view.wiring?.picked) - Number(a.id === view.wiring?.picked),
    ),
  );
</script>

{#if count > 0}
  <div
    role="toolbar"
    aria-label={m.editor_wire()}
    class="canvas-chip no-scrollbar flex h-11 max-w-full items-center gap-1 overflow-x-auto rounded-md px-2 text-sm whitespace-nowrap ring-1 ring-border/60 elevation-1"
  >
    <span role="status" class="shrink-0 px-1 tabular-nums">
      {m.editor_wire_selected({ count })}
    </span>
    {#each strings as string (string.id)}
      <Button
        variant={string.id === primary ? "default" : "ghost"}
        size="sm"
        class="shrink-0 gap-2"
        onclick={() => {
          onact(wireInto(string.id));
        }}
      >
        <span class="size-3 shrink-0 rounded-full" style:background={string.colour}></span>
        {m.editor_wire_into({ name: string.values.name })}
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
      {m.editor_wire_new()}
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
