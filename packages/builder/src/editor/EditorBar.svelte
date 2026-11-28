<!--
  The editor's bar over its canvas (#908): the modes the filter offers, each a button that shows
  whether it is chosen, and under it why the last step was refused and its warnings. Save is the
  inspector's foot's (#928).
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Mode, View } from "./editor.ts";
  import { worded } from "./words.ts";

  let {
    view,
    onact,
  }: {
    view: View;
    /** A mode, asked for. */
    onact: (action: Action) => void;
  } = $props();

  const MODES = [
    ["select", m.editor_mode_select],
    ["move", m.editor_mode_move],
    ["rotate", m.editor_mode_rotate],
    ["resize", m.editor_mode_resize],
    ["editShape", m.editor_mode_edit_shape],
    ["line", m.editor_mode_line],
    ["rectangle", m.editor_mode_rectangle],
    ["roofFromLines", m.editor_mode_roof_from_lines],
  ] as const satisfies readonly (readonly [Mode, () => string])[];

  /** The modes the filter offers, as the bar shows them. */
  const offered = $derived(MODES.filter(([mode]) => view.modes.includes(mode)));

  /** Why the last step was refused, and its warnings, in words. */
  const notices = $derived([
    ...new Set(
      [...(view.refused === undefined ? [] : [view.refused]), ...view.warnings].map(({ code }) =>
        worded(code),
      ),
    ),
  ]);
</script>

<div class="absolute top-3 left-3 flex flex-col items-start gap-1.5">
  <div
    role="toolbar"
    aria-label={m.builder_tools()}
    class="canvas-chip flex items-center gap-0.5 rounded-md p-0.5 ring-1 ring-border/60 elevation-1"
  >
    {#each offered as [mode, label] (mode)}
      <Button
        variant={view.mode === mode ? "secondary" : "ghost"}
        size="sm"
        aria-pressed={view.mode === mode}
        onclick={() => {
          onact(mode);
        }}
      >
        {label()}
      </Button>
    {/each}
  </div>
  {#if view.asks !== undefined}
    <p role="status" class="canvas-chip rounded-md px-2.5 py-1.5 text-sm ring-1 ring-border/60">
      {m.editor_asks_object()}
    </p>
  {/if}
  {#each notices as notice (notice)}
    <p
      aria-live="polite"
      class="canvas-chip rounded-md px-2.5 py-1.5 text-sm ring-1 ring-border/60"
    >
      {notice}
    </p>
  {/each}
</div>
