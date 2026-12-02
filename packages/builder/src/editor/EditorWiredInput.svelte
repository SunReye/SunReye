<!--
  The input Wire's bar puts the string a drag made on (ADR 31 *The input*, #1023): its input, or
  "Ohne Eingang", opening each input of `device`.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Button } from "@sunreye/ui/button";
  import * as DropdownMenu from "@sunreye/ui/dropdown-menu";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { wireInput } from "./wire-actions.ts";

  let {
    input,
    device,
    onact,
  }: {
    /** The string's input, from 1; none where it is on none. */
    input: number | undefined;
    /** The inverter whose inputs are offered, and how many it has. */
    device: { readonly id: number; readonly inputs: number };
    onact: (action: Action) => void;
  } = $props();

  const label = $derived(
    input === undefined ? m.editor_wire_no_input() : m.editor_wire_input({ input }),
  );
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant="ghost" size="sm" class="shrink-0 gap-1">
        {label}
        <ChevronDown class="size-4" />
      </Button>
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="start" class="w-44">
    {#each { length: device.inputs }, at (at)}
      <DropdownMenu.Item
        class="min-h-10"
        onSelect={() => {
          onact(wireInput(device.id, at + 1));
        }}
      >
        {m.editor_wire_input({ input: at + 1 })}
      </DropdownMenu.Item>
    {/each}
  </DropdownMenu.Content>
</DropdownMenu.Root>
