<!--
  One row of the inspector's numbers (ADR 31 *The inspector's numbers*, #941, #1025): its label and
  a number, typed into where it has a field: Enter or leaving the field sends it as one undo step,
  and the field then shows the value in force. A number said in words, "gemischt", is not typed.
-->
<script lang="ts">
  import { tick } from "svelte";
  import type { Id } from "@sunreye/scene";
  import { Input } from "@sunreye/ui/input";
  import * as Item from "@sunreye/ui/item";
  import type { Entry } from "./editor.ts";
  import type { Field, Shown } from "./fields.ts";
  import { shownNumber, typedNumber } from "./numbers.ts";

  let {
    id,
    shown,
    inForce,
    onenter,
  }: {
    id: Id;
    shown: Shown;
    /** The number in force of `field` of element `id`, as shown; none once it is not inspected. */
    inForce: (id: Id, field: Field) => string | undefined;
    onenter: (entry: Entry) => void;
  } = $props();

  const { label, field, value, digits, unit, text } = $derived(shown);

  /** Sends the field's value where it differs from the one shown, then shows the value in force. */
  async function sent(
    event: Event & { currentTarget: HTMLInputElement },
    typed: Field,
  ): Promise<void> {
    const input = event.currentTarget;
    const number = typedNumber(input.value);

    if (number !== undefined && number !== value) onenter({ id, field: typed, value: number });

    // Written to the field itself once the answer shows: a taken value reads as typed and a
    // refused one as before, and either way the field's own text is what Svelte last saw, so it
    // would leave what was typed.
    await tick();
    input.value = inForce(id, typed) ?? input.value;
  }
</script>

<Item.Root size="sm" class="min-h-11 rounded-none border-0 px-4 py-1.5">
  <Item.Content>
    <Item.Title class="font-normal text-muted-foreground">{label}</Item.Title>
  </Item.Content>
  <Item.Actions class="gap-1">
    {#if field === undefined}
      <span class="tabular-nums">{text ?? shownNumber(value, digits)}</span>
    {:else}
      <Input
        aria-label={label}
        class="h-8 w-24 text-right tabular-nums"
        inputmode="decimal"
        value={shownNumber(value, digits)}
        onchange={(event) => {
          void sent(event, field);
        }}
      />
    {/if}
    <span class="w-5 text-muted-foreground">{text === undefined ? unit : ""}</span>
  </Item.Actions>
</Item.Root>
