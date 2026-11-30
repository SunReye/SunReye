<!--
  The editor's mode bar (ADR 35 *Zones*, #929): a vertical rail along the canvas's left edge,
  centred, one button for each mode the filter offers, greyed with the menu's reason where the
  selection cannot take it (#966); on a touch device Snap and Mehrfach at its foot, standing for
  Alt and Shift.
-->
<script lang="ts">
  import Layers from "@lucide/svelte/icons/layers";
  import Magnet from "@lucide/svelte/icons/magnet";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { MODES } from "./modes-bar.ts";
  import { worded } from "./words.ts";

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

  /** The modes the filter offers, as the rail shows them: each named, and greyed with why where
   * the selection cannot take it. */
  const offered = $derived(
    MODES.filter(([mode]) => view.modes.includes(mode)).map(([mode, label, Icon]) => {
      const why = view.unavailable[mode];

      return {
        mode,
        name: label(),
        Icon,
        greyed: why !== undefined,
        title: why === undefined ? label() : `${label()}: ${worded(why)}`,
      };
    }),
  );
</script>

<div
  role="toolbar"
  aria-label={m.builder_tools()}
  aria-orientation="vertical"
  class="canvas-chip absolute top-1/2 left-3 z-10 flex max-h-[calc(100%-9rem)] -translate-y-1/2 flex-col gap-0.5 overflow-y-auto rounded-md p-0.5 ring-1 ring-border/60 elevation-1"
>
  {#each offered as { mode, name, Icon, greyed, title } (mode)}
    <!-- Greyed, not disabled: the reason stays a tooltip, and the controller refuses the mode. -->
    <Button
      variant={view.mode === mode ? "secondary" : "ghost"}
      size="icon-lg"
      class={{ "opacity-50": greyed }}
      aria-label={name}
      aria-disabled={greyed}
      {title}
      aria-pressed={view.mode === mode}
      onclick={() => {
        onact(mode);
      }}
    >
      <Icon />
    </Button>
  {/each}
  {#if touch}
    <hr class="mx-1 my-0.5 border-border/60" />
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
