<!--
  The document's controls at the canvas's top right (ADR 35 *Layout*, #1019, #1029): undo, redo and,
  where the inspector is a column beside the canvas, Save. Over a sheet Save stands in its peek;
  on a phone the canvas has no such cluster: its undo lies lower right and its redo is in Save's
  popover.
-->
<script lang="ts">
  import Redo2 from "@lucide/svelte/icons/redo-2";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import EditorSave from "./EditorSave.svelte";
  import { layout } from "./layout.svelte.ts";

  let {
    view,
    refusal,
    onact,
    onday,
  }: {
    view: View;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    onact: (action: Action) => void;
    onday: (day: string) => void;
  } = $props();
</script>

<div
  class="canvas-chip absolute top-3 right-3 z-10 flex items-center gap-0.5 rounded-md p-0.5 ring-1 ring-border/60 elevation-1"
  role="group"
  aria-label={m.editor_document()}
>
  <Button
    variant="ghost"
    size="icon-lg"
    aria-label={m.builder_undo()}
    onclick={() => {
      onact("undo");
    }}
  >
    <Undo2 />
  </Button>
  <Button
    variant="ghost"
    size="icon-lg"
    aria-label={m.editor_redo()}
    onclick={() => {
      onact("redo");
    }}
  >
    <Redo2 />
  </Button>
  {#if !layout.sheeted}
    <span aria-hidden="true" class="mx-0.5 h-6 w-px bg-border"></span>
    <EditorSave {view} {refusal} {onact} {onday} />
  {/if}
</div>
