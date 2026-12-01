<!--
  A rack field in the inspector (ADR 35 *Racks*, #988): its module type, its modules' orientation,
  its rows single or back to back, and its left-out places, each brought back. Each choice sets
  its recipe, one undo step, its modules made again.
-->
<script lang="ts">
  import type { Derived, Orientation } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import { orientationChoices } from "./words.ts";

  type Rack = Extract<Derived, { readonly kind: "rackField" }>;

  let {
    id,
    rack,
    types,
    onenter,
  }: {
    id: number;
    rack: Rack;
    /** The document's module types. */
    types: View["types"];
    onenter: (entry: Entry) => void;
  } = $props();

  /** Its left-out places by row and column, each counted from 0. */
  const left = $derived(
    rack.modules.flatMap((ids, row) =>
      ids.flatMap((module, column) => (module === null ? [[row, column] as const] : [])),
    ),
  );

  const isOrientation = (value: string): value is Orientation =>
    value === "portrait" || value === "landscape";

  function typed(chosen: string): void {
    if (chosen !== "") onenter({ ids: [id], property: "moduleType", value: Number(chosen) });
  }

  function oriented(chosen: string): void {
    if (isOrientation(chosen)) onenter({ ids: [id], property: "orientation", value: chosen });
  }

  function rowed(chosen: string): void {
    if (chosen !== "") onenter({ ids: [id], property: "backToBack", value: chosen === "pairs" });
  }

  function brought(row: number, column: number): void {
    const rest = left.filter(([other, at]) => other !== row || at !== column);

    onenter({ ids: [id], property: "leftOut", value: rest.map(([r, c]) => [r, c]) });
  }
</script>

<EditorChoice
  title={m.editor_field_module_type()}
  choices={types.map(({ id: type, name }) => ({ value: String(type), label: name }))}
  current={String(rack.moduleType)}
  onchoose={typed}
/>
<EditorChoice
  title={m.editor_orientation()}
  choices={orientationChoices()}
  current={rack.orientation}
  onchoose={oriented}
/>
<EditorChoice
  title={m.editor_rack_rows()}
  choices={[
    { value: "single", label: m.editor_rack_single() },
    { value: "pairs", label: m.editor_rack_back_to_back() },
  ]}
  current={rack.backToBack ? "pairs" : "single"}
  onchoose={rowed}
/>
{#if left.length > 0}
  <section class="flex flex-col gap-1.5" aria-label={m.editor_rack_left_out()}>
    <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_rack_left_out()}</h3>
    <ul class="flex flex-col gap-1">
      {#each left as [row, column] (`${row}.${column}`)}
        <li class="flex items-center justify-between gap-2 px-1 text-sm">
          <span>{m.editor_rack_place({ row: row + 1, column: column + 1 })}</span>
          <Button
            variant="outline"
            size="sm"
            onclick={() => {
              brought(row, column);
            }}
          >
            {m.editor_rack_bring_back()}
          </Button>
        </li>
      {/each}
    </ul>
  </section>
{/if}
