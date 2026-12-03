<!--
  The inspector's frame (ADR 35 *Layout*, #929): a column beside the canvas, or on a phone and a
  portrait tablet a sheet over its lower edge, a canvas chip without blur (ADR 21); the column is
  the kit's card. Pulled down the sheet peeks at its handle, Save and its header, whose buttons work; its body
  cannot be reached; pulled
  up it hides the canvas's lower zones. The inspector's levels draw their own headers, the first thing under the grip, so a
  peeking sheet shows its level's.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Card from "@sunreye/ui/card";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import EditorGrip from "./EditorGrip.svelte";
  import EditorSave from "./EditorSave.svelte";
  import { PEEK } from "./layout.svelte.ts";

  let {
    sheeted,
    open,
    onopen,
    view,
    refusal,
    onact,
    onday,
    children,
  }: {
    /** A sheet over the canvas, not a column beside it. */
    sheeted: boolean;
    /** The sheet is pulled up. */
    open: boolean;
    onopen: (open: boolean) => void;
    /** What Save and its options, which stand in the peek, read and say. */
    view: View;
    refusal: (code: string) => string;
    onact: (action: Action) => void;
    onday: (day: string) => void;
    children: Snippet;
  } = $props();
</script>

{#if sheeted}
  <aside
    aria-label={m.editor_inspector()}
    class="canvas-chip absolute inset-x-0 bottom-0 z-20 flex h-[min(78%,760px)] min-h-0 flex-col overflow-hidden rounded-t-lg border border-b-0 border-border/60 elevation-4 transition-transform duration-(--motion-move) ease-(--motion-ease-in-out)"
    style:transform={open ? undefined : `translateY(calc(100% - ${PEEK}px))`}
  >
    <div class="relative">
      <EditorGrip {open} {onopen} />
      <div class="absolute inset-y-0 right-2 flex items-center gap-0.5">
        <EditorSave compact {view} {refusal} {onact} {onday} />
      </div>
    </div>
    <div class="flex min-h-0 flex-1 flex-col">
      {@render children()}
    </div>
  </aside>
{:else}
  <!-- Beside the canvas, over nothing live: the kit's card, ambient glass. -->
  <Card.Root
    element="aside"
    aria-label={m.editor_inspector()}
    class="min-h-0 w-80 gap-0 rounded-none border-l border-border/60 py-0 ring-0"
  >
    {@render children()}
  </Card.Root>
{/if}
