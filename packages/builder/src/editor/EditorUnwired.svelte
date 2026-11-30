<!--
  The foot of the Strings level (ADR 35 *The Strings group*, *Auto-stringing*, #960): a last row
  that counts the unwired modules and selects them, and for each roof face that holds some,
  by its number on the Modules level, "automatisch verdrahten", one undo step.
-->
<script lang="ts">
  import Cable from "@lucide/svelte/icons/cable";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import type { Wiring } from "./strings.ts";
  import { wireAuto } from "./wire-actions.ts";

  let { wiring, onact }: { wiring: Wiring; onact: (action: Action) => void } = $props();
</script>

{#if wiring.unwired.length > 0}
  <Button
    variant="ghost"
    size="sm"
    class="justify-start gap-2"
    onclick={() => {
      onact("wire.unwired");
    }}
  >
    <span class="size-3 shrink-0 rounded-full bg-muted-foreground"></span>
    {m.editor_wire_unwired({ count: wiring.unwired.length })}
  </Button>
{/if}
{#each wiring.unwiredFaces as { face, number, modules } (face)}
  <Button
    variant="outline"
    size="sm"
    class="justify-start"
    onclick={() => {
      onact(wireAuto(face));
    }}
  >
    <Cable />
    {m.editor_wire_auto_face({ number, count: modules })}
  </Button>
{/each}
