<!--
  The status line (ADR 35 *Zones*, #929): one row at the canvas's lower left that never wraps or
  grows; what does not fit scrolls sideways. Empty, it is not drawn. Here it says what the mode waits for, a
  drawing tool's next click among it (ADR 31, amended 2026-12-02), on a phone
  Wire's roof view first, what Wire's last drag named or left (#1023, #1024), why the last
  step was refused (its warnings stand under their row and value: ADR 35 *A warning*); the powers
  and the strings are #911's.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { View } from "./editor.ts";
  import { layout } from "./layout.svelte.ts";
  import { wireWords } from "./wire-words.ts";
  import { worded } from "./words.ts";

  let { view }: { view: View } = $props();

  const ASKS = {
    object: m.editor_asks_object,
    face: m.editor_asks_face,
    type: m.editor_asks_type,
  } satisfies Record<NonNullable<View["asks"]>, () => string>;

  const WAITS = {
    corner: m.editor_waits_corner,
    wall: m.editor_waits_wall,
    depth: m.editor_waits_depth,
    point: m.editor_waits_point,
    onward: m.editor_waits_onward,
    outline: m.editor_waits_outline,
    marking: m.editor_waits_marking,
  } satisfies Record<NonNullable<View["waits"]>, () => string>;

  /** On a phone Wire asks for a roof view first: its modules are too small to hit otherwise
   * (ADR 31 *Touch*). */
  const roofFirst = $derived(
    layout.phone &&
      view.mode === "wire" &&
      !Object.values(view.cameras).some(({ kind }) => kind === "roof"),
  );

  /** What Wire's last drag says and why the last step was refused, in words. */
  const notices = $derived([
    ...wireWords(view),
    ...(view.refused === undefined ? [] : [worded(view.refused.code)]),
  ]);
</script>

{#if view.asks !== undefined || view.waits !== undefined || roofFirst || notices.length > 0}
  <div
    role="group"
    aria-label={m.editor_status()}
    class="canvas-chip no-scrollbar flex h-9 max-w-full items-center gap-3 overflow-x-auto rounded-md px-2.5 text-sm whitespace-nowrap ring-1 ring-border/60"
  >
    {#if view.asks !== undefined}
      <span role="status" class="shrink-0">
        {ASKS[view.asks]()}
      </span>
    {:else if view.waits !== undefined}
      <span role="status" class="shrink-0">{WAITS[view.waits]()}</span>
    {:else if roofFirst}
      <span role="status" class="shrink-0">{m.editor_wire_asks_roof()}</span>
    {/if}
    {#each notices as notice (notice)}
      <span aria-live="polite" class="shrink-0">{notice}</span>
    {/each}
  </div>
{/if}
