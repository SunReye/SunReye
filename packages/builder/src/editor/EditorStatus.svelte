<!--
  The status line (ADR 35 *Zones*, #929): one row at the canvas's lower left that never wraps or
  grows; what does not fit scrolls sideways. Empty, it is not drawn. Here it says what the mode waits for, on a phone
  Wire's roof view first, the string a Wire drag named (#1023), why the last
  step was refused and its warnings; the powers and the strings are #911's.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { View } from "./editor.ts";
  import { layout } from "./layout.svelte.ts";
  import { worded } from "./words.ts";

  let { view }: { view: View } = $props();

  const ASKS = {
    object: m.editor_asks_object,
    face: m.editor_asks_face,
    type: m.editor_asks_type,
  } satisfies Record<NonNullable<View["asks"]>, () => string>;

  /** On a phone Wire asks for a roof view first: its modules are too small to hit otherwise
   * (ADR 31 *Touch*). */
  const roofFirst = $derived(
    layout.phone &&
      view.mode === "wire" &&
      !Object.values(view.cameras).some(({ kind }) => kind === "roof"),
  );

  /** The string or AC circuit a Wire drag begun on a wired module names. */
  const named = $derived.by(() => {
    const rows = [...(view.wiring?.strings ?? []), ...(view.wiring?.circuits ?? [])];
    const row = rows.find(({ id }) => id === view.named);

    return row === undefined ? undefined : m.editor_wire_named({ name: row.values.name });
  });

  /** Why the last step was refused, and its warnings, in words. */
  const notices = $derived([
    ...new Set(
      [...(view.refused === undefined ? [] : [view.refused]), ...view.warnings].map(({ code }) =>
        worded(code),
      ),
    ),
  ]);
</script>

{#if view.asks !== undefined || roofFirst || named !== undefined || notices.length > 0}
  <div
    role="group"
    aria-label={m.editor_status()}
    class="canvas-chip no-scrollbar flex h-9 max-w-full items-center gap-3 overflow-x-auto rounded-md px-2.5 text-sm whitespace-nowrap ring-1 ring-border/60"
  >
    {#if view.asks !== undefined}
      <span role="status" class="shrink-0">
        {ASKS[view.asks]()}
      </span>
    {:else if roofFirst}
      <span role="status" class="shrink-0">{m.editor_wire_asks_roof()}</span>
    {/if}
    {#if named !== undefined}
      <span aria-live="polite" class="shrink-0">{named}</span>
    {/if}
    {#each notices as notice (notice)}
      <span aria-live="polite" class="shrink-0">{notice}</span>
    {/each}
  </div>
{/if}
