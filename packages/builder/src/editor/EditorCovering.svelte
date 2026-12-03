<!--
  A roof face's covering (#944, ADR 35 *What is known of a face*): unknown, or one of the
  coverings; a note only, every face is drawn and shades alike.
-->
<script lang="ts">
  import type { Covering } from "@sunreye/scene";
  import * as ToggleGroup from "@sunreye/ui/toggle-group";
  import { m } from "../paraglide/messages.js";
  import { COVERINGS, UNKNOWN } from "./properties.ts";

  let {
    current,
    mixed = false,
    onchoose,
  }: {
    /** None while unknown. */
    current: Covering | undefined;
    /** Several faces differ in it: none is pressed, and it says so (#1026). */
    mixed?: boolean;
    onchoose: (chosen: string) => void;
  } = $props();
</script>

<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">
    {m.editor_property_covering()}{#if mixed}
      · {m.editor_mixed()}{/if}
  </h3>
  <ToggleGroup.Root
    type="single"
    variant="outline"
    aria-label={m.editor_property_covering()}
    class="flex-wrap justify-start"
    bind:value={() => (mixed ? "" : (current ?? UNKNOWN)), onchoose}
  >
    <ToggleGroup.Item value={UNKNOWN}>{m.editor_covering_unknown()}</ToggleGroup.Item>
    {#each Object.entries(COVERINGS) as [covering, words] (covering)}
      <ToggleGroup.Item value={covering}>{words()}</ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>
</div>
