<!--
  A number several objects share (ADR 35 *The inspector*, #1026): typed once, sent as one `set` of
  every id; blank with "gemischt" in it where they differ. Enter or leaving the field sends it, and
  the field then shows the value in force.
-->
<script lang="ts">
  import { tick } from "svelte";
  import { Input } from "@sunreye/ui/input";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";
  import { shownNumber, typedNumber } from "./numbers.ts";
  import type { Same } from "./shared.ts";

  let {
    label,
    same,
    digits,
    unit,
    ontype,
  }: {
    label: string;
    same: Same<number>;
    digits: number;
    unit: string;
    ontype: (value: number) => void;
  } = $props();

  const shown = $derived(same.value === undefined ? "" : shownNumber(same.value, digits));

  async function sent(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const input = event.currentTarget;
    const number = typedNumber(input.value);

    if (number !== undefined && (same.mixed || number !== same.value)) ontype(number);

    // The field's own text is what Svelte last saw: a refused value would stay typed.
    await tick();
    input.value = shown;
  }
</script>

<Item.Root size="sm" class="min-h-11 rounded-none border-0 px-4 py-1.5">
  <Item.Content>
    <Item.Title class="font-normal text-muted-foreground">{label}</Item.Title>
  </Item.Content>
  <Item.Actions class="gap-1">
    <Input
      aria-label={label}
      class="h-8 w-24 text-right tabular-nums"
      inputmode="decimal"
      placeholder={same.mixed ? m.editor_mixed() : undefined}
      value={shown}
      onchange={(event) => {
        void sent(event);
      }}
    />
    <span class="w-5 text-muted-foreground">{unit}</span>
  </Item.Actions>
</Item.Root>
