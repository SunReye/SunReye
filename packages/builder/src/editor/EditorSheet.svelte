<!--
  The inspector's frame (ADR 35 *Layout*, #929): a column beside the canvas, or on a phone and a
  portrait tablet a sheet over its lower edge, a canvas chip without blur (ADR 21). Pulled down
  it peeks at its header and its body cannot be reached; pulled up it hides the canvas's lower
  zones. The header is always in view.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "../paraglide/messages.js";
  import EditorGrip from "./EditorGrip.svelte";
  import { PEEK } from "./layout.svelte.ts";

  let {
    sheeted,
    open,
    onopen,
    header,
    children,
  }: {
    /** A sheet over the canvas, not a column beside it. */
    sheeted: boolean;
    /** The sheet is pulled up. */
    open: boolean;
    onopen: (open: boolean) => void;
    header: Snippet;
    children: Snippet;
  } = $props();
</script>

<aside
  aria-label={m.editor_inspector()}
  class={[
    "flex min-h-0 flex-col border-border/60",
    sheeted
      ? "canvas-chip absolute inset-x-0 bottom-0 z-20 h-[min(78%,760px)] overflow-hidden rounded-t-lg border border-b-0 elevation-4 transition-transform duration-(--motion-move) ease-(--motion-ease-in-out)"
      : "w-80 border-l bg-background/80 backdrop-blur",
  ]}
  style:transform={sheeted && !open ? `translateY(calc(100% - ${PEEK}px))` : undefined}
>
  {#if sheeted}
    <EditorGrip {open} {onopen} />
  {/if}
  {@render header()}
  <div class="flex min-h-0 flex-1 flex-col" inert={sheeted && !open}>
    {@render children()}
  </div>
</aside>
