<!--
  What stands on the selected building or roof face (ADR 35 *The inspector*, #1025): a building's
  kinds by count, each opening as a list of its own, and the one "＋" that adds. Under the values,
  never a verb in their place.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import EditorCountRow from "./EditorCountRow.svelte";
  import EditorPlus from "./EditorPlus.svelte";
  import { plusOf } from "./plus.ts";
  import { countsOf, type Count } from "./row-groups.ts";

  let {
    view,
    onact,
    ondrill,
    onhover,
  }: {
    view: View;
    onact: (action: Action) => void;
    ondrill: (count: Count) => void;
    onhover: (id: number | undefined) => void;
  } = $props();

  const one = $derived(view.inspected.length === 1 ? view.inspected[0] : undefined);

  /** The building the one selected is, or is a part of, where it has one. */
  const building = $derived(
    one?.kind === "building" || one?.kind === "part" ? one.building : undefined,
  );

  const counts = $derived(building === undefined ? [] : countsOf(view.listed, building));

  const groups = $derived(plusOf(view));

  const title = $derived(one?.kind === "face" ? m.editor_stands_on_face() : m.editor_stands_on());
</script>

{#if counts.length > 0 || groups.length > 0}
  <section class="flex flex-col gap-0.5" aria-label={title}>
    <div class="flex items-center justify-between px-1">
      <h3 class="text-xs font-medium text-muted-foreground">{title}</h3>
      <EditorPlus {groups} {onact} />
    </div>
    {#each counts as count (count.name)}
      <EditorCountRow counted={count} {ondrill} {onhover} />
    {/each}
  </section>
{/if}
