<!--
  A part's roof or wall colour (#944, ADR 35 *Colours*): none, which draws the clay, one of the
  swatches, or a custom colour typed as `#rrggbb`, since the kit has no colour picker.
-->
<script lang="ts">
  import { tick } from "svelte";
  import { Input } from "@sunreye/ui/input";
  import * as ToggleGroup from "@sunreye/ui/toggle-group";
  import { m } from "../paraglide/messages.js";
  import { CLAY, ownOf, type Swatch } from "./properties.ts";

  let {
    title,
    swatches,
    current,
    plain = m.editor_swatch_clay(),
    mixed = false,
    onchoose,
  }: {
    title: string;
    /** What the toggle for none is called: the clay without another word. */
    plain?: string;
    swatches: readonly Swatch[];
    /** The part's own colour; none for the clay. */
    current: string | undefined;
    /** Several objects differ in it: none is pressed, and it says so (#1026). */
    mixed?: boolean;
    /** A swatch, the clay or a typed colour chosen. */
    onchoose: (chosen: string) => void;
  } = $props();

  /** Sends a custom colour typed, then shows the one in force: a refused one as before. */
  async function typed(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const input = event.currentTarget;
    const colour = input.value.trim();

    if (colour !== "") onchoose(colour);

    await tick();
    input.value = mixed ? "" : ownOf(current, swatches);
  }
</script>

<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">
    {title}{#if mixed}
      · {m.editor_mixed()}{/if}
  </h3>
  <div class="flex flex-wrap items-center gap-2 px-1">
    <ToggleGroup.Root
      type="single"
      variant="outline"
      aria-label={title}
      bind:value={() => (mixed ? "" : (current ?? CLAY)), onchoose}
    >
      <ToggleGroup.Item value={CLAY} aria-label={plain}>
        {plain}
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
      value={mixed ? "" : ownOf(current, swatches)}
      onchange={(event) => {
        void typed(event);
      }}
    />
  </div>
</div>
