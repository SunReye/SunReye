<!--
  The selection's exact numbers in the inspector (ADR 31 *The inspector's numbers*, #928, #941):
  one building's or part's length, width, position and a turn to make, a part's eave height, a
  roof face's pitch and an opening's width, height and sill take a typed value, Enter or leaving
  the field sends it as one undo step; the other numbers are shown, and under them what no handle
  sizes (#944). An opening that needs a new place says so under them, and so does why the last
  step was refused.
-->
<script lang="ts">
  import type { Id, Notice } from "@sunreye/scene";
  import type { Entry, View } from "./editor.ts";
  import EditorName from "./EditorName.svelte";
  import EditorRoofChooser from "./EditorRoofChooser.svelte";
  import EditorFieldGroup from "./EditorFieldGroup.svelte";
  import EditorProperties from "./EditorProperties.svelte";
  import { groupsOf, notesOf, type Field } from "./fields.ts";
  import { shownNumber } from "./numbers.ts";
  import { kindWords, shownName } from "./row-words.ts";
  import { worded } from "./words.ts";

  let {
    inspected,
    listed,
    measured,
    refused,
    asked,
    onenter,
  }: {
    inspected: View["inspected"];
    listed: View["listed"];
    measured: View["measured"];
    refused: Notice | undefined;
    /** The roof change waiting for a yes. */
    asked: View["roofAsked"];
    onenter: (entry: Entry) => void;
  } = $props();

  /** The number in force of `field` of element `id`, as shown; none once it is not inspected. */
  function inForce(id: Id, field: Field): string | undefined {
    const one = inspected.find((each) => each.id === id);
    const shown = one && groupsOf(one, measured).flatMap(({ rows }) => rows);
    const row = shown?.find((each) => each.field === field);

    return row && shownNumber(row.value, row.digits);
  }
</script>

{#each inspected as one (one.id)}
  <section class="flex flex-col gap-3" aria-label={kindWords(one.kind)}>
    <!-- Several selected: each is named over its numbers. -->
    {#if inspected.length > 1}
      <h3 class="px-1 text-sm font-medium">{kindWords(one.kind)}</h3>
    {/if}
    {#if one.building !== undefined}
      <EditorName
        building={one.building}
        name={one.name}
        shown={shownName(one, listed)}
        {onenter}
      />
    {/if}
    {#if one.building !== undefined && one.roofing !== undefined}
      <EditorRoofChooser building={one.building} roofing={one.roofing} {asked} {onenter} />
    {/if}
    {#each groupsOf(one, measured) as group (group.title)}
      <EditorFieldGroup id={one.id} {group} {inForce} {onenter} />
    {/each}
    <EditorProperties {one} {onenter} />
  </section>
{/each}
{#each notesOf(inspected) as note (note)}
  <p role="status" class="px-1 text-sm text-warning">{note}</p>
{/each}
{#if refused !== undefined}
  <p role="alert" class="px-1 text-sm text-destructive">{worded(refused.code)}</p>
{/if}
