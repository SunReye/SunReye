<!--
  Gebäude zeichnen's question (ADR 31 *Against a building*, #1036): a rectangle drawn with a wall
  on another building's wall asks "Zum Haus hinzufügen?" above the view bar. Hinzufügen makes it a
  part of that building, Eigenes Gebäude a building of its own; Esc or another click drops it.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import EditorChipBar from "./EditorChipBar.svelte";
  import type { Joining } from "./joining.ts";

  let { onact }: { onact: (action: Joining) => void } = $props();
</script>

{#snippet question()}
  <span class="px-2">{m.editor_joining()}</span>
  <Button
    onclick={() => {
      onact("join");
    }}
  >
    {m.editor_joining_join()}
  </Button>
  <Button
    variant="ghost"
    onclick={() => {
      onact("standAlone");
    }}
  >
    {m.editor_joining_alone()}
  </Button>
{/snippet}

<EditorChipBar label={m.editor_joining()} role="toolbar" groups={[question]} />
