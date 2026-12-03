<!--
  The level switcher (ADR 35 *Layout*, #1019): the levels in working order, Ertrag set apart, as
  the kit's segmented control at the canvas's top left; one select button naming the level where
  the canvas is too narrow for it. A level chosen clears the selection and keeps the camera
  (ADR 31); the Strings level enters Wire.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Button } from "@sunreye/ui/button";
  import * as DropdownMenu from "@sunreye/ui/dropdown-menu";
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

  function choose(next: string): void {
    const chosen = LEVEL_WORDS.find(([each]) => each === next)?.[0];

    if (chosen !== undefined && chosen !== level) onact(`level.${chosen}`);
  }
</script>

<div class="absolute top-3 left-3 z-10">
  {#if narrow}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            aria-label={m.editor_levels()}
            class="canvas-chip h-11 gap-1.5 px-3 ring-1 ring-border/60 elevation-1"
          >
            {titleOf(level)}
            <ChevronDown />
          </Button>
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-44" variant="canvas-chip">
        <DropdownMenu.RadioGroup value={level} onValueChange={choose}>
          {#each options as [each, text] (each)}
            <DropdownMenu.RadioItem value={each} closeOnSelect class="min-h-10">
              {text}
            </DropdownMenu.RadioItem>
          {/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {:else}
    <Segmented
      canvas
      {options}
      value={level}
      apart="ertrag"
      label={m.editor_levels()}
      onchange={(next) => {
        onact(`level.${next}`);
      }}
    />
  {/if}
</div>
