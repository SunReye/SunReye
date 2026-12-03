<!--
  A level's objects (ADR 31 *Lists*, ADR 35 *The inspector*, #941, #1025): each building with what
  stands on it by kind and count, on the sheet with no card. A row its filter picks selects its
  object as a click in the canvas would; a building the filter does not pick only heads its rows.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { View } from "./editor.ts";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";
  import EditorListLine from "./EditorListLine.svelte";
  import EditorCountRow from "./EditorCountRow.svelte";
  import type { Row } from "./listing.ts";
  import { entriesOf, rowsOfKind, type Count, type Entry, type Marked } from "./row-groups.ts";
  import { rowWords } from "./row-words.ts";

  let {
    rows,
    warnings,
    counted = false,
    marked,
    onselect,
    onremove,
    onhover,
    ondrill,
  }: {
    rows: readonly Row[];
    /** The last step's warnings: a row's object's stand under it. */
    warnings: View["warnings"];
    /** What stands on a building is listed by kind and count (the Buildings level). */
    counted?: boolean;
    /** The objects whose rows are marked. */
    marked: Marked;
    onselect: (id: Id) => void;
    /** An object whose device is gone is removed from its row. */
    onremove: (id: Id) => void;
    /** The pointer is over the object's row, or off it. */
    onhover: (id: Id | undefined) => void;
    /** What stands on a building, of one kind: its rows open as a list. */
    ondrill: (count: Count) => void;
  } = $props();

  const entries = $derived<readonly Entry[]>(
    counted ? entriesOf(rows) : rows.map((row) => ({ row })),
  );

  const keyOf = (entry: Entry): string =>
    "row" in entry
      ? `${entry.row.kind}:${entry.row.id}`
      : `${entry.counted.name}:${entry.counted.building}`;

  const isMarked = ({ id, part }: Row): boolean =>
    marked.includes(id) || (part !== undefined && marked.includes(part));

  /** An object of the counted kind is marked: those folded into a count have no row of their own. */
  const countMarked = ({ building, name }: Count): boolean =>
    rowsOfKind(rows, building, name).some((row) => isMarked(row));
</script>

{#if rows.length > 0}
  <Item.Group aria-label={m.editor_level_list()} class="gap-0.5">
    {#each entries as entry (keyOf(entry))}
      {#if "counted" in entry}
        <EditorCountRow
          counted={entry.counted}
          marked={countMarked(entry.counted)}
          {ondrill}
          {onhover}
        />
      {:else if entry.row.pickable}
        <EditorListLine
          row={entry.row}
          {warnings}
          marked={isMarked(entry.row)}
          {onselect}
          {onremove}
          {onhover}
        />
      {:else}
        <h3 class="px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground">
          {rowWords(entry.row)}
        </h3>
      {/if}
    {/each}
  </Item.Group>
{/if}
