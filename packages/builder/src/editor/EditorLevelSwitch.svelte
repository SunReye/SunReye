<!--
  The level switcher (ADR 35 *Layout*, #1019): the levels in working order, Ertrag set apart, as
  the kit's segmented control at the canvas's top left; one select button naming the level where
  the canvas is too narrow for it. A level chosen clears the selection and keeps the camera
  (ADR 31); the Strings level enters Wire.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Button } from "@sunreye/ui/button";
  import ChoicePicker from "../components/choice-picker.svelte";
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { LEVEL_WORDS, titleOf } from "./level-words.ts";
  import type { Level } from "./levels.ts";

  let {
    level,
    narrow,
    onact,
  }: {
    level: Level;
    /** The canvas is too narrow for the control: one button names the level. */
    narrow: boolean;
    onact: (action: Action) => void;
  } = $props();

  const options = LEVEL_WORDS.map(([each, label]) => [each, label()] as const);

  const choices = options.map(([value, label]) => ({ value, label }));
  let open = $state(false);

  function choose(next: string): void {
    const chosen = LEVEL_WORDS.find(([each]) => each === next)?.[0];

    if (chosen !== undefined) onact(`level.${chosen}`);
  }
</script>

<div class="absolute top-3 left-3 z-10">
  {#if narrow}
    <Button
      variant="ghost"
      aria-label={m.editor_levels()}
      aria-haspopup="dialog"
      aria-expanded={open}
      class="canvas-chip h-11 gap-1.5 px-3 ring-1 ring-border/60 elevation-1"
      onclick={() => (open = true)}
    >
      {titleOf(level)}
      <ChevronDown />
    </Button>
    <ChoicePicker
      label={m.editor_levels()}
      options={choices}
      value={level}
      onchoose={choose}
      bind:open
    />
  {:else}
    <Segmented
      canvas
      {options}
      value={level}
      apart="ertrag"
      label={m.editor_levels()}
      onchange={choose}
    />
  {/if}
</div>
