<!--
  What one inspected object carries that no handle sizes (#944, ADR 35): a building's name, a
  part's roof and wall colour from swatches or a custom colour and its open mark, a roof face's
  covering and whether its pitch was measured. Each choice is one `set`, one undo step; the
  context menu's Properties drills the inspector here.
-->
<script lang="ts">
  import { tick } from "svelte";
  import { Checkbox } from "@sunreye/ui/checkbox";
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import type { Inspected } from "./picking.ts";
  import EditorColours from "./EditorColours.svelte";
  import EditorCovering from "./EditorCovering.svelte";
  import { coloured, covered, marked, named, ROOF_SWATCHES, WALL_SWATCHES } from "./properties.ts";

  let { one, onenter }: { one: Inspected; onenter: (entry: Entry) => void } = $props();

  const values = $derived(one.values);

  function send(entry: Entry | undefined): void {
    if (entry !== undefined) onenter(entry);
  }

  /** Sends the name typed, then shows the name in force: a refused one as before. */
  async function rename(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const input = event.currentTarget;

    if (input.value !== (one.name ?? "")) send(named(one.id, input.value));

    await tick();
    input.value = one.name ?? "";
  }
</script>

{#snippet group(title: string)}
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{title}</h3>
{/snippet}

{#snippet mark(property: "open" | "pitchConfirmed", label: string, ticked: boolean)}
  <label class="flex min-h-11 items-center gap-3 px-1 text-sm">
    <Checkbox checked={ticked} onCheckedChange={(next) => send(marked(one.id, property, next))} />
    {label}
  </label>
{/snippet}

{#if one.kind === "building"}
  <div class="flex flex-col gap-1.5">
    {@render group(m.editor_properties())}
    <Input
      aria-label={m.editor_property_name()}
      placeholder={m.editor_property_unnamed()}
      maxlength={80}
      value={one.name ?? ""}
      onchange={(event) => {
        void rename(event);
      }}
    />
  </div>
{:else if values?.kind === "part"}
  <EditorColours
    title={m.editor_property_roof_colour()}
    swatches={ROOF_SWATCHES}
    current={values.roofColour}
    onchoose={(chosen) => send(coloured(one.id, "roofColour", chosen))}
  />
  <EditorColours
    title={m.editor_property_wall_colour()}
    swatches={WALL_SWATCHES}
    current={values.wallColour}
    onchoose={(chosen) => send(coloured(one.id, "wallColour", chosen))}
  />
  {@render mark("open", m.editor_property_open(), values.open ?? false)}
{:else if values?.kind === "face"}
  <EditorCovering current={values.covering} onchoose={(chosen) => send(covered(one.id, chosen))} />
  {@render mark(
    "pitchConfirmed",
    m.editor_property_pitch_confirmed(),
    values.pitchConfirmed ?? false,
  )}
{/if}
