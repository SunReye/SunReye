<!--
  The inspector sheet's handle (ADR 35 *Layout*, #929): a tap toggles the sheet, a pull up opens
  it and a pull down lets it rest. The sheet itself moves by CSS; the finger decides which.
-->
<script lang="ts">
  import { Pressable } from "@sunreye/ui/pressable";
  import { m } from "../paraglide/messages.js";

  let { open, onopen }: { open: boolean; onopen: (open: boolean) => void } = $props();

  /** Pixels a pull must go to be a pull, not a tap. */
  const PULL = 24;

  let from: { readonly id: number; readonly y: number } | undefined;

  /** A pull ends in a click too, which must not toggle the sheet back. */
  let pulled = false;
</script>

<Pressable
  type="button"
  aria-label={m.editor_inspector_pull()}
  aria-expanded={open}
  class="flex h-7 shrink-0 touch-none items-center justify-center"
  onpointerdown={(event) => {
    from = { id: event.pointerId, y: event.clientY };
    pulled = false;
  }}
  onpointerup={(event) => {
    if (from?.id !== event.pointerId) return;

    const dy = event.clientY - from.y;

    from = undefined;
    pulled = Math.abs(dy) >= PULL;

    if (pulled) onopen(dy < 0);
  }}
  onpointercancel={() => {
    from = undefined;
  }}
  onclick={() => {
    if (!pulled) onopen(!open);

    pulled = false;
  }}
>
  <span class="h-1.5 w-10 rounded-sm bg-foreground/20"></span>
</Pressable>
