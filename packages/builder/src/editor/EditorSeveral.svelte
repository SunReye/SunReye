<!--
  The page for several objects (ADR 35 *The inspector*, #1026): what `set` takes for all of them,
  shown once and "gemischt" where they differ, then each object as a row that selects it alone.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Entry, View } from "./editor.ts";
  import EditorListRow from "./EditorListRow.svelte";
  import EditorShared from "./EditorShared.svelte";
  import { sharedOf } from "./shared.ts";
  import { factWords, objectWords, rowWords } from "./row-words.ts";

  let {
    inspected,
    listed,
    types,
    onenter,
    onselect,
    onhover,
  }: {
    inspected: View["inspected"];
    /** The level's rows, which name the objects. */
    listed: View["listed"];
    /** The document's module types. */
    types: View["types"];
    onenter: (entry: Entry) => void;
    onselect: (id: Id) => void;
    onhover: (id: Id | undefined) => void;
  } = $props();

  const shared = $derived(sharedOf(inspected));

  /** Each object's row where its level lists it, else its kind's name. */
  const rows = $derived(
    inspected.map((one) => {
      const row = listed.find(({ id, part }) => id === one.id || part === one.id);

      return {
        id: one.id,
        label: row === undefined ? objectWords(one) : rowWords(row),
        fact: row?.fact === undefined ? undefined : factWords(row.fact),
      };
    }),
  );
</script>

{#if shared !== undefined}
  <EditorShared {shared} {types} {onenter} />
{/if}
<ul class="flex flex-col">
  {#each rows as { id, label, fact } (id)}
    <li>
      <EditorListRow
        {label}
        {fact}
        onclick={() => {
          onselect(id);
        }}
        onhover={(over) => {
          onhover(over ? id : undefined);
        }}
      />
    </li>
  {/each}
</ul>
