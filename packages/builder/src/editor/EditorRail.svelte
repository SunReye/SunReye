<!--
  The editor's mode rail (ADR 35 *Zones*, ADR 31 *The rail*, #929, #1019): a vertical toggle group
  along the canvas's left edge, centred, one button for each mode the filter offers, a rule
  between its groups. A tooltip names a mode with its key and, where the selection cannot take it
  and it is greyed, why (#966), in the menu's words. On a touch device Snap and Mehrfach stand at
  its foot for Alt and Shift.
-->
<script lang="ts">
  import Layers from "@lucide/svelte/icons/layers";
  import Magnet from "@lucide/svelte/icons/magnet";
  import { Button } from "@sunreye/ui/button";
  import * as Kbd from "@sunreye/ui/kbd";
  import * as ToggleGroup from "@sunreye/ui/toggle-group";
  import * as Tooltip from "@sunreye/ui/tooltip";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import type { Mode } from "./filter.ts";
  import { railOf } from "./rail-groups.ts";

  let {
    view,
    touch,
    onact,
  }: {
    view: View;
    /** A finger is a pointer: Snap and Mehrfach show. */
    touch: boolean;
    /** A mode or a toggle, asked for. */
    onact: (action: Action) => void;
  } = $props();

  const groups = $derived(railOf(view));

  /** A mode asked for. A tap on the pressed one changes nothing. */
  const choose = (mode: Mode) => () => {
    onact(mode);
  };
</script>

<Tooltip.Provider>
  <div
    role="toolbar"
    aria-label={m.builder_tools()}
    aria-orientation="vertical"
    class="canvas-chip absolute top-1/2 left-3 z-10 flex max-h-[calc(100%-9rem)] -translate-y-1/2 flex-col gap-0.5 overflow-y-auto rounded-md p-0.5 ring-1 ring-border/60 elevation-1"
  >
    <ToggleGroup.Root
      type="single"
      orientation="vertical"
      size="lg"
      spacing={0}
      bind:value={() => view.mode, () => {}}
      class="flex-col gap-0.5"
    >
      {#each groups as group, at (at)}
        {#if at > 0}
          <hr aria-hidden="true" class="mx-1 my-0.5 border-border/60" />
        {/if}
        {#each group as { mode, name, Icon, key, reason } (mode)}
          <Tooltip.Root>
            <Tooltip.Trigger>
              {#snippet child({ props })}
                <!-- Greyed, not disabled: the reason stays a tooltip, and the controller refuses the mode. -->
                <ToggleGroup.Item
                  {...props}
                  value={mode}
                  aria-label={name}
                  aria-disabled={reason !== undefined}
                  class={{ "opacity-50": reason !== undefined }}
                  onclick={choose(mode)}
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
        {/each}
      {/each}
    </ToggleGroup.Root>
    {#if touch}
      <hr aria-hidden="true" class="mx-1 my-0.5 border-border/60" />
      <Button
        variant={view.snapping ? "secondary" : "ghost"}
        size="icon-lg"
        aria-label={m.editor_snap()}
        title={m.editor_snap()}
        aria-pressed={view.snapping}
        onclick={() => {
          onact("snap");
        }}
      >
        <Magnet />
      </Button>
      <Button
        variant={view.multiple ? "secondary" : "ghost"}
        size="icon-lg"
        aria-label={m.editor_multiple()}
        title={m.editor_multiple()}
        aria-pressed={view.multiple}
        onclick={() => {
          onact("multiple");
        }}
      >
        <Layers />
      </Button>
    {/if}
  </div>
</Tooltip.Provider>
