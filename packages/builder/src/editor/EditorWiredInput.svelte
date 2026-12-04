<!--
  The input Wire's bar puts the string a drag made on (ADR 31 *The input*, #1023): its input, or
  "Ohne Eingang", opening each input of `device`.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Button } from "@sunreye/ui/button";
  import ChoicePicker from "../components/choice-picker.svelte";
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

  let open = $state(false);

  const choices = $derived(
    Array.from({ length: device.inputs }, (_, at) => ({
      value: at + 1,
      label: m.editor_wire_input({ input: at + 1 }),
    })),
  );

  const label = $derived(
    input === undefined ? m.editor_wire_no_input() : m.editor_wire_input({ input }),
  );
</script>

<Button
  variant="ghost"
  class="shrink-0 gap-1"
  aria-haspopup="dialog"
  aria-expanded={open}
  onclick={() => (open = true)}
>
  {label}
  <ChevronDown class="size-4" />
</Button>
<ChoicePicker
  bind:open
  label={m.editor_string_input()}
  options={choices}
  value={input}
  onchoose={(next) => onact(wireInput(device.id, next))}
/>
