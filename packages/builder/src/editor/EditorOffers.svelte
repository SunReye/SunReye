<!--
  What the phone's "+" sheet offers to add at this level and selection (ADR 35 *Layout*, #929,
  #977): the ready dormers, the openings, the roof items, the obstacles and the plant's devices
  without an equipment object, each placed as the inspector's add list places it.
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import EditorAdds from "./EditorAdds.svelte";
  import EditorEquipment from "./EditorEquipment.svelte";
  import { listsEquipment } from "./equipment-adding.ts";
  import EditorGround from "./EditorGround.svelte";
  import EditorReady from "./EditorReady.svelte";
  import EditorRoofAdds from "./EditorRoofAdds.svelte";

  let { view, onact }: { view: View; onact: (action: Action) => void } = $props();
</script>

{#if view.dormers}
  <EditorReady kind="dormer" {onact} />
{/if}
{#if view.openings}
  <EditorAdds {onact} />
{/if}
{#if view.roofItems}
  <EditorRoofAdds {onact} />
{/if}
{#if view.obstacles}
  <EditorGround {onact} />
{/if}
{#if listsEquipment(view)}
  <EditorEquipment offered={view.equipment} {onact} />
{/if}
