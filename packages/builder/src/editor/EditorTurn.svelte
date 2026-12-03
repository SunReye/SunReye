<!--
  A turn to make (ADR 31 *Rotation*, ADR 35 *The inspector*, #1025): two quarter-turn buttons,
  anticlockwise and clockwise seen from above, and a field for an exact angle that is applied on
  Enter and empties. The engine stores no heading, so there is no angle to read back.
-->
<script lang="ts">
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import { QUARTER } from "./fields.ts";
  import { typedNumber } from "./numbers.ts";

  let { id, onenter }: { id: Id; onenter: (entry: Entry) => void } = $props();

  let text = $state("");

  function key(event: KeyboardEvent): void {
    if (event.key === "Escape") text = "";

    if (event.key !== "Enter") return;

    const value = typedNumber(text);

    if (value !== undefined) onenter({ id, field: "turn", value });

    text = "";
  }
</script>

<Item.Root size="sm" class="min-h-11 rounded-none border-0 px-4 py-1.5">
  <Item.Content>
    <Item.Title class="font-normal text-muted-foreground">{m.editor_turn_by()}</Item.Title>
  </Item.Content>
  <Item.Actions class="gap-1">
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={m.editor_turn_left()}
      onclick={() => {
        onenter({ id, field: "turn", value: QUARTER.left });
      }}
    >
      <RotateCcw />
    </Button>
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={m.editor_turn_right()}
      onclick={() => {
        onenter({ id, field: "turn", value: QUARTER.right });
      }}
    >
      <RotateCw />
    </Button>
    <Input
      aria-label={m.editor_turn_by()}
      class="h-8 w-20 text-right tabular-nums"
      inputmode="decimal"
      bind:value={text}
      onkeydown={key}
    />
    <span class="w-5 text-muted-foreground">°</span>
  </Item.Actions>
</Item.Root>
