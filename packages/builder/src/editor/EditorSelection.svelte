<!--
  The selection in the inspector: its exact numbers and what it carries, and for one module, field
  or roof face where the filter picks modules, its modules (#958), a module's string (#960) and
  a module's or an optimizer's optimizer (#969).
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFields from "./EditorFields.svelte";
  import EditorModules from "./EditorModules.svelte";
  import EditorOptimizer from "./EditorOptimizer.svelte";

  let {
    view,
    onact,
    onenter,
  }: {
    view: View;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
  } = $props();

  const one = $derived(view.inspected.length === 1 ? view.inspected[0] : undefined);
</script>

<EditorFields
  inspected={view.inspected}
  measured={view.measured}
  refused={view.refused}
  {onenter}
/>
{#if one?.kind === "optimizer"}
  <EditorOptimizer {one} optimized={view.optimizing.one} {onenter} {onact} />
{:else if one !== undefined}
  <EditorModules
    {one}
    types={view.types}
    fill={view.fill}
    laying={view.laying}
    restring={view.restring}
    optimized={view.optimizing.one}
    {onenter}
    {onact}
  />
{/if}
