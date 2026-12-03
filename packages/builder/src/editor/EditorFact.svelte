<!--
  One read-only row of an inspector page (ADR 35 *The inspector*, #1026): what is, said beside
  its label, with nothing to type into.
-->
<script lang="ts">
  import * as Item from "@sunreye/ui/item";

  let { label, value }: { label: string; value: string } = $props();
</script>

<Item.Root size="sm" class="min-h-11 rounded-none border-0 px-4 py-1.5">
  <Item.Content>
    <Item.Title class="font-normal text-muted-foreground">{label}</Item.Title>
  </Item.Content>
  <Item.Actions>
    <span class="tabular-nums">{value}</span>
  </Item.Actions>
</Item.Root>
