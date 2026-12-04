<!-- Direct entry replaces the numeric wheel until committed or cancelled. -->
<script lang="ts">
  import Pencil from "@lucide/svelte/icons/pencil";
  import { Button } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import { m } from "../../paraglide/messages.js";
  import { getLocale } from "../../paraglide/runtime.js";
  import type { Editable, Rows } from "./editable.ts";
  import Wheel from "./wheel.svelte";

  let {
    edit,
    rows,
    index = $bindable(0),
    current,
  }: {
    edit: Extract<Editable, { kind: "number" }>;
    rows: Rows;
    index?: number;
    current?: number | undefined;
  } = $props();

  const nf = $derived(new Intl.NumberFormat(getLocale()));
  const parts = $derived(nf.formatToParts(1234.5));
  const group = $derived(parts.find((p) => p.type === "group")?.value ?? "");
  const decimal = $derived(parts.find((p) => p.type === "decimal")?.value ?? ".");

  let typing = $state(false);
  let typed = $state("");

  function commitTyped(): void {
    typing = false;

    const n = Number(typed.replaceAll(group, "").replace(decimal, "."));

    if (Number.isFinite(n) && typed.trim() !== "") index = rows.index(n);
  }

  function focusSelect(node: HTMLInputElement) {
    node.focus();
    node.select();
  }
</script>

{#if typing}
  <div class="grid h-[220px] place-items-center">
    <Input
      {@attach focusSelect}
      bind:value={typed}
      inputmode="decimal"
      class="h-12 w-36 text-center text-xl font-semibold tabular-nums"
      onkeydown={(e) => {
        if (e.key === "Enter") commitTyped();

        if (e.key === "Escape") {
          e.stopPropagation();
          typing = false;
        }
      }}
      onblur={commitTyped}
      aria-label={m.editor_type({ name: edit.name })}
    />
  </div>
{:else}
  <div class="relative">
    <Wheel
      {rows}
      bind:index
      {current}
      format={(value) => nf.format(value)}
      unit={edit.unit}
      ariaLabel={edit.name}
      marker="dot"
    />
    <Button
      variant="ghost"
      size="icon"
      class="absolute top-1/2 right-1 size-11 -translate-y-1/2"
      onclick={() => {
        typed = nf.format(rows.at(index));
        typing = true;
      }}
      aria-label={m.editor_type({ name: edit.name })}
    >
      <Pencil />
    </Button>
  </div>
{/if}
