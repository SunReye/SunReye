<!--
  What stands on a building, of one kind, as a row of its list (ADR 31 *Lists*, #1025): its kind
  by name and count, opening as a list of its own.
-->
<script lang="ts">
  import EditorListRow from "./EditorListRow.svelte";
  import type { Count } from "./row-groups.ts";
  import { COUNTED_WORDS } from "./row-words.ts";

  let {
    counted,
    marked = false,
    ondrill,
    onhover,
  }: {
    counted: Count;
    /** An object of this kind is marked: it has no row of its own, so its group is. */
    marked?: boolean;
    ondrill: (count: Count) => void;
    /** The pointer is over the building, or off it. */
    onhover: (id: number | undefined) => void;
  } = $props();
</script>

<EditorListRow
  nested
  opens
  {marked}
  label={COUNTED_WORDS[counted.name]()}
  fact={String(counted.count)}
  onclick={() => {
    ondrill(counted);
  }}
  onhover={(over) => {
    onhover(over ? counted.building : undefined);
  }}
/>
