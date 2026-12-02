<!-- Each kit overlay opened at once, as the builder opens it over the canvas (ADR 21). -->
<script lang="ts">
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import * as DropdownMenu from "@sunreye/ui/dropdown-menu";
  import * as Popover from "@sunreye/ui/popover";
  import * as Tooltip from "@sunreye/ui/tooltip";

  let {
    kind,
    variant,
  }: {
    kind: "context-menu" | "dropdown-menu" | "popover" | "tooltip";
    variant?: "canvas-chip";
  } = $props();
</script>

{#if kind === "context-menu"}
  <ContextMenu.Root open>
    <ContextMenu.Trigger>Trigger</ContextMenu.Trigger>
    <ContextMenu.Content {variant}>
      <ContextMenu.Item>Item</ContextMenu.Item>
    </ContextMenu.Content>
  </ContextMenu.Root>
{:else if kind === "dropdown-menu"}
  <DropdownMenu.Root open>
    <DropdownMenu.Trigger>Trigger</DropdownMenu.Trigger>
    <DropdownMenu.Content {variant}>
      <DropdownMenu.Item>Item</DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
{:else if kind === "popover"}
  <Popover.Root open>
    <Popover.Trigger>Trigger</Popover.Trigger>
    <Popover.Content {variant}>Content</Popover.Content>
  </Popover.Root>
{:else}
  <Tooltip.Provider>
    <Tooltip.Root open>
      <Tooltip.Trigger>Trigger</Tooltip.Trigger>
      <Tooltip.Content {variant}>Content</Tooltip.Content>
    </Tooltip.Root>
  </Tooltip.Provider>
{/if}
