<script lang="ts">
  import { Pressable } from "@sunreye/ui/pressable";
  import { m } from "../paraglide/messages.js";

  let { open, onopen }: { open: boolean; onopen: (open: boolean) => void } = $props();

  const TAP = 8;
  let start: { readonly id: number; readonly x: number; readonly y: number } | undefined;
  let touched = false;
</script>

<Pressable
  aria-label={m.editor_inspector_pull()}
  aria-expanded={open}
  class="mx-auto flex h-11 w-20 shrink-0 touch-none items-center justify-center"
  onpointerdown={(event) => {
    touched = false;
    if (event.pointerType === "touch")
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }}
  onpointerup={(event) => {
    if (start?.id !== event.pointerId) return;

    const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);

    start = undefined;
    touched = true;

    // A mobile browser can suppress the click after a swipe moves the drawer.
    if (distance <= TAP) onopen(!open);
  }}
  onpointercancel={() => {
    start = undefined;
  }}
  onclick={(event) => {
    if (!touched || event.detail === 0) onopen(!open);
  }}
>
  <span class="h-1.5 w-10 rounded-sm bg-foreground/20"></span>
</Pressable>
