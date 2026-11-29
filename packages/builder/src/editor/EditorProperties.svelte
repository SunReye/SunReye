<!--
  What one inspected object carries that no handle sizes (#944, ADR 35): a building's name, a
  part's roof and wall colour from swatches or a custom colour and its open mark, a roof face's
  covering and whether its pitch was measured. A custom colour is typed as `#rrggbb`: the kit has
  no colour picker. Each choice is one `set`, one undo step; the
  context menu's Properties drills the inspector here.
-->
<script lang="ts">
  import { tick } from "svelte";
  import { Checkbox } from "@sunreye/ui/checkbox";
  import { Input } from "@sunreye/ui/input";
  import * as ToggleGroup from "@sunreye/ui/toggle-group";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import type { Inspected } from "./picking.ts";
  import {
    CLAY,
    coloured,
    COVERINGS,
    covered,
    marked,
    named,
    ROOF_SWATCHES,
    UNKNOWN,
    WALL_SWATCHES,
    type Swatch,
  } from "./properties.ts";

  let { one, onenter }: { one: Inspected; onenter: (entry: Entry) => void } = $props();

  const values = $derived(one.values);

  function send(entry: Entry | undefined): void {
    if (entry !== undefined) onenter(entry);
  }

  /** The colour in force where no swatch is it: the custom field shows it. */
  const ownOf = (current: string | undefined, swatches: readonly Swatch[]): string =>
    current === undefined || swatches.some(({ colour }) => colour === current) ? "" : current;

  /** Sends a custom colour typed, then shows the one in force: a refused one as before. */
  async function recolour(
    event: Event & { currentTarget: HTMLInputElement },
    property: "roofColour" | "wallColour",
    swatches: readonly Swatch[],
  ): Promise<void> {
    const input = event.currentTarget;
    const typed = input.value.trim();

    if (typed !== "") send(coloured(one.id, property, typed));

    await tick();

    const part = values?.kind === "part" ? values : undefined;

    input.value = ownOf(part?.[property], swatches);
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

{#snippet colours(
  property: "roofColour" | "wallColour",
  title: string,
  swatches: readonly Swatch[],
  current: string | undefined,
)}
  <div class="flex flex-col gap-1.5">
    {@render group(title)}
    <div class="flex flex-wrap items-center gap-2 px-1">
      <ToggleGroup.Root
        type="single"
        variant="outline"
        aria-label={title}
        bind:value={() => current ?? CLAY, (next) => send(coloured(one.id, property, next))}
      >
        <ToggleGroup.Item value={CLAY} aria-label={m.editor_swatch_clay()}>
          {m.editor_swatch_clay()}
        </ToggleGroup.Item>
        {#each swatches as swatch (swatch.colour)}
          <ToggleGroup.Item value={swatch.colour} aria-label={swatch.name()}>
            <span
              class="size-4 rounded-full ring-1 ring-border"
              style:background-color={swatch.colour}
            ></span>
          </ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
      <Input
        aria-label={`${title}: ${m.editor_property_own_colour()}`}
        placeholder="#rrggbb"
        class="h-8 w-28 font-mono"
        value={ownOf(current, swatches)}
        onchange={(event) => {
          void recolour(event, property, swatches);
        }}
      />
    </div>
  </div>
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
  {@render colours("roofColour", m.editor_property_roof_colour(), ROOF_SWATCHES, values.roofColour)}
  {@render colours("wallColour", m.editor_property_wall_colour(), WALL_SWATCHES, values.wallColour)}
  {@render mark("open", m.editor_property_open(), values.open ?? false)}
{:else if values?.kind === "face"}
  <div class="flex flex-col gap-1.5">
    {@render group(m.editor_property_covering())}
    <ToggleGroup.Root
      type="single"
      variant="outline"
      aria-label={m.editor_property_covering()}
      class="flex-wrap justify-start"
      bind:value={() => values.covering ?? UNKNOWN, (next) => send(covered(one.id, next))}
    >
      <ToggleGroup.Item value={UNKNOWN}>{m.editor_covering_unknown()}</ToggleGroup.Item>
      {#each Object.entries(COVERINGS) as [covering, words] (covering)}
        <ToggleGroup.Item value={covering}>{words()}</ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>
  </div>
  {@render mark(
    "pitchConfirmed",
    m.editor_property_pitch_confirmed(),
    values.pitchConfirmed ?? false,
  )}
{/if}
