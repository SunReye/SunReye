<!--
  The next step's chip (ADR 31 *The next step is offered*, #1027): over the canvas, above the view
  bar, for the one roof face selected. An empty face offers Fläche füllen; one holding modules in no
  string says how many and offers Automatisch verdrahten.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import EditorChipBar from "./EditorChipBar.svelte";
  import type { NextStep } from "./next-step.ts";

  let { next, onnext }: { next: NextStep; onnext: (action: NextStep["action"]) => void } = $props();
</script>

{#snippet step()}
  {#if "modules" in next}
    <span class="px-1 tabular-nums">{m.editor_wire_unwired({ count: next.modules })}</span>
  {/if}
  <Button
    onclick={() => {
      onnext(next.action);
    }}
  >
    {"modules" in next ? m.editor_wire_auto() : m.editor_menu_fill_face()}
  </Button>
{/snippet}

<EditorChipBar label={m.editor_next_step()} role="toolbar" groups={[step]} />
