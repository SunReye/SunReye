<!--
  One mode on the rail (ADR 31 *The rail*, #1019): a toggle of the kit's group, a tooltip naming it
  with its key and, where the selection cannot take it, why it is greyed (#966), in the menu's
  words. Greyed, not disabled: the reason stays a tooltip, and the controller refuses the mode.
-->
<script lang="ts">
  import * as Kbd from "@sunreye/ui/kbd";
  import * as ToggleGroup from "@sunreye/ui/toggle-group";
  import * as Tooltip from "@sunreye/ui/tooltip";
  import type { Railed } from "./rail-groups.ts";

  let { item, onchoose }: { item: Railed; onchoose: () => void } = $props();

  const { mode, name, Icon, key, reason } = $derived(item);
</script>

<Tooltip.Root>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <ToggleGroup.Item
        {...props}
        value={mode}
        aria-label={name}
        aria-disabled={reason !== undefined}
        class={{ "opacity-50": reason !== undefined }}
        onclick={onchoose}
      >
        <Icon />
      </ToggleGroup.Item>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="right" sideOffset={8} variant="canvas-chip">
    {name}
    {#if key !== undefined}<Kbd.Root>{key}</Kbd.Root>{/if}
    {#if reason !== undefined}<span class="text-muted-foreground">{reason}</span>{/if}
  </Tooltip.Content>
</Tooltip.Root>
