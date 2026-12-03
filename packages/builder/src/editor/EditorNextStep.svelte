<!--
  The next step's chip (ADR 31 *The next step is offered*, #1027): over the canvas, above the view
  bar, for the one roof face selected. An empty face offers Fläche füllen; one holding modules in no
  string says how many and offers Automatisch verdrahten.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { NextStep } from "./next-step.ts";

  let { next, onnext }: { next: NextStep; onnext: (action: NextStep["action"]) => void } = $props();
</script>

<div
  role="toolbar"
  aria-label={m.editor_next_step()}
  class="canvas-chip flex h-11 max-w-full items-center gap-2 rounded-md px-2 text-sm whitespace-nowrap ring-1 ring-border/60 elevation-1"
>
  {#if "modules" in next}
    <span class="px-1 tabular-nums">{m.editor_wire_unwired({ count: next.modules })}</span>
  {/if}
  <Button
    size="sm"
    onclick={() => {
      onnext(next.action);
    }}
  >
    {"modules" in next ? m.editor_wire_auto() : m.editor_menu_fill_face()}
  </Button>
</div>
