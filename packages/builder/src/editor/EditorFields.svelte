<!--
  The selection's exact numbers in the inspector (ADR 31 *The inspector's numbers*, #928, #941):
  one building's or part's length, width, position and a turn to make, a part's eave height, a
  roof face's pitch and an opening's width, height and sill take a typed value, Enter or leaving
  the field sends it as one undo step; the other numbers are shown, and under them what no handle
  sizes (#944). An opening that needs a new place says so under them, and so does why the last
  step was refused.
-->
<script lang="ts">
  import { tick } from "svelte";
  import type { Id, Notice } from "@sunreye/scene";
  import { Input } from "@sunreye/ui/input";
  import * as Item from "@sunreye/ui/item";
  import type { Entry, View } from "./editor.ts";
  import EditorProperties from "./EditorProperties.svelte";
  import { groupsOf, notesOf, type Field, type Shown } from "./fields.ts";
  import { shownNumber } from "./numbers.ts";
  import { kindWords } from "./row-words.ts";
  import { worded } from "./words.ts";

  let {
    inspected,
    measured,
    refused,
    onenter,
  }: {
    inspected: View["inspected"];
    measured: View["measured"];
    refused: Notice | undefined;
    onenter: (entry: Entry) => void;
  } = $props();

  /** A typed number: a decimal comma as a point; none where it is no number. */
  function numberOf(text: string): number | undefined {
    const value = Number(text.trim().replace(",", "."));

    return text.trim() === "" || !Number.isFinite(value) ? undefined : value;
  }

  /** The number in force of `field` of element `id`, as shown; none once it is not inspected. */
  function inForce(id: Id, field: Field): string | undefined {
    const one = inspected.find((each) => each.id === id);
    const shown = one && groupsOf(one, measured).flatMap(({ rows }) => rows);
    const row = shown?.find((each) => each.field === field);

    return row && shownNumber(row.value, row.digits);
  }

  /** Sends the field's value where it differs from the one shown, then shows the value in force. */
  async function sent(
    event: Event & { currentTarget: HTMLInputElement },
    id: Id,
    field: Field,
    was: number,
  ) {
    const input = event.currentTarget;
    const value = numberOf(input.value);

    if (value !== undefined && value !== was) onenter({ id, field, value });

    // Written to the field itself once the answer shows: a taken value reads as typed and a
    // refused one as before, and either way the field's own text is what Svelte last saw, so it
    // would leave what was typed.
    await tick();
    input.value = inForce(id, field) ?? input.value;
  }
</script>

{#snippet row(id: Id, { label, field, value, digits, unit }: Shown)}
  <Item.Root size="sm" class="min-h-11 rounded-none border-0 px-4 py-1.5">
    <Item.Content>
      <Item.Title class="font-normal text-muted-foreground">{label}</Item.Title>
    </Item.Content>
    <Item.Actions class="gap-1">
      {#if field === undefined}
        <span class="tabular-nums">{shownNumber(value, digits)}</span>
      {:else}
        <Input
          aria-label={label}
          class="h-8 w-24 text-right tabular-nums"
          inputmode="decimal"
          value={shownNumber(value, digits)}
          onchange={(event) => {
            void sent(event, id, field, value);
          }}
        />
      {/if}
      <span class="w-5 text-muted-foreground">{unit}</span>
    </Item.Actions>
  </Item.Root>
{/snippet}

{#each inspected as one (one.id)}
  <section class="flex flex-col gap-3" aria-label={kindWords(one.kind)}>
    <!-- Several selected: each is named over its numbers. -->
    {#if inspected.length > 1}
      <h3 class="px-1 text-sm font-medium">{kindWords(one.kind)}</h3>
    {/if}
    {#each groupsOf(one, measured) as { title, rows } (title)}
      <div class="flex flex-col gap-1.5">
        <h3 class="px-1 text-xs font-medium text-muted-foreground">{title}</h3>
        <Item.Group class="gap-0 divide-y divide-border/60 rounded-lg ring-1 ring-border/60">
          {#each rows as shown (shown.label)}
            {@render row(one.id, shown)}
          {/each}
        </Item.Group>
      </div>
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
