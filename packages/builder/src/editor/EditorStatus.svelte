<!--
  The status line (ADR 35 *Zones*, #929): one row at the canvas's lower left that never wraps or
  grows; what does not fit scrolls sideways. Empty, it is not drawn. Here it says what the mode waits for, why the last
  step was refused and its warnings; the powers and the strings are #911's.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { View } from "./editor.ts";
  import { worded } from "./words.ts";

  let { view }: { view: View } = $props();

  const ASKS = {
    object: m.editor_asks_object,
    face: m.editor_asks_face,
    type: m.editor_asks_type,
  } satisfies Record<NonNullable<View["asks"]>, () => string>;

  /** Why the last step was refused, and its warnings, in words. */
  const notices = $derived([
    ...new Set(
      [...(view.refused === undefined ? [] : [view.refused]), ...view.warnings].map(({ code }) =>
        worded(code),
      ),
    ),
  ]);
</script>

{#if view.asks !== undefined || notices.length > 0}
  <div
    role="group"
    aria-label={m.editor_status()}
    class="canvas-chip no-scrollbar flex h-9 max-w-full items-center gap-3 overflow-x-auto rounded-md px-2.5 text-sm whitespace-nowrap ring-1 ring-border/60"
  >
    {#if view.asks !== undefined}
      <span role="status" class="shrink-0">
        {ASKS[view.asks]()}
      </span>
    {/if}
    {#each notices as notice (notice)}
      <span aria-live="polite" class="shrink-0">{notice}</span>
    {/each}
  </div>
{/if}
