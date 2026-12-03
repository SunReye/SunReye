<!--
  One choice of a few words in the inspector (#951, ADR 35): a ground surface's or a fence's finish,
  a car place's loadpoint. The toggles wrap, as no segmented row does; none pressed while the value
  is none of them.
-->
<script lang="ts">
  import * as ToggleGroup from "@sunreye/ui/toggle-group";
  import { m } from "../paraglide/messages.js";

  let {
    title,
    choices,
    current,
    mixed = false,
    onchoose,
  }: {
    title: string;
    choices: readonly { readonly value: string; readonly label: string }[];
    /** None where nothing chosen is one of them. */
    current: string | undefined;
    /** Several objects differ in it: none is pressed, and it says so (#1026). */
    mixed?: boolean;
    onchoose: (chosen: string) => void;
  } = $props();
</script>

<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">
    {title}{#if mixed}
      · {m.editor_mixed()}{/if}
  </h3>
  <ToggleGroup.Root
    type="single"
    variant="outline"
    aria-label={title}
    class="flex-wrap justify-start"
    bind:value={() => (mixed ? "" : (current ?? "")), onchoose}
  >
    {#each choices as { value, label } (value)}
      <ToggleGroup.Item {value}>{label}</ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>
</div>
