<!--
  The views' button of the view bar (ADR 32, #927, #1020): its menu, closed until asked for, flies
  the 3D camera to a preset view.
-->
<script lang="ts">
  import Rotate3d from "@lucide/svelte/icons/rotate-3d";
  import { Button } from "@sunreye/ui/button";
  import * as DropdownMenu from "@sunreye/ui/dropdown-menu";
  import { m } from "../paraglide/messages.js";
  import type { Asked } from "./views.ts";

  let { onlook }: { onlook: (asked: Asked) => void } = $props();

  const PRESETS = [
    ["north", m.view_north],
    ["east", m.view_east],
    ["south", m.view_south],
    ["west", m.view_west],
    ["top", m.view_top],
    ["isometric", m.view_isometric],
  ] as const satisfies readonly (readonly [Asked, () => string])[];
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        aria-label={m.builder_views()}
        class="canvas-chip size-11 ring-1 ring-border/60 elevation-1"
      >
        <Rotate3d />
      </Button>
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Content side="top" class="w-44" variant="canvas-chip">
    {#each PRESETS as [asked, label] (asked)}
      <DropdownMenu.Item
        class="min-h-10"
        onSelect={() => {
          onlook(asked);
        }}
      >
        {label()}
      </DropdownMenu.Item>
    {/each}
  </DropdownMenu.Content>
</DropdownMenu.Root>
