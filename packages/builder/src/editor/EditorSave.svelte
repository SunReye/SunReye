<!--
  Save and its options (ADR 35 *Layout*, #1019, #1029): the filled button only while a step is
  unsaved, and reading "Gespeichert" otherwise at the canvas's top right; in a sheet's peek `compact`
  it is there only while a step is unsaved, its options always. The options' popover holds the day
  the layout applies from, what the last Save kept and its warnings, or why it was not kept, which
  opens it, and on a phone redo.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Button } from "@sunreye/ui/button";
  import * as Popover from "@sunreye/ui/popover";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import EditorSaveNotes from "./EditorSaveNotes.svelte";
  import { unkeptWords } from "./words.ts";

  let {
    view,
    refusal,
    onact,
    onday,
    compact = false,
  }: {
    view: View;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    onact: (action: Action) => void;
    onday: (day: string) => void;
    /** In a sheet's peek: small, and Save only while a step is unsaved. */
    compact?: boolean;
  } = $props();

  let open = $state(false);

  const placement = $derived(
    compact
      ? {
          side: "top" as const,
          sideOffset: 12,
          avoidCollisions: false,
          class:
            "w-72 max-h-(--bits-floating-available-height) max-w-[calc(100vw-1rem)] gap-2 overflow-y-auto overscroll-contain p-3",
        }
      : { class: "w-72 gap-2" },
  );

  /** Why the last Save was not kept: the modules it names, the core's reason, or that it was
   * not reached. */
  const unkept = $derived(
    view.unkept === undefined ? undefined : unkeptWords(view.unkept, view.misplaced, refusal),
  );

  // A Save that was not kept says why where the Save is.
  $effect(() => {
    if (unkept !== undefined) open = true;
  });
</script>

{#if view.unsaved}
  <span role="status" aria-label={m.editor_unsaved()} class="sr-only"></span>
{/if}
{#if !compact || view.unsaved}
  <Button
    variant={view.unsaved ? "default" : "ghost"}
    size={compact ? "xs" : "lg"}
    disabled={view.saving || !view.unsaved}
    onclick={() => {
      onact("save");
    }}
  >
    {view.unsaved ? m.builder_save() : m.editor_saved()}
  </Button>
{/if}
<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size={compact ? "icon-xs" : "icon-lg"}
        aria-label={m.editor_save_options()}
      >
        <ChevronDown />
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content align="end" variant="canvas-chip" {...placement}>
    <EditorSaveNotes {view} {unkept} {onact} {onday} />
  </Popover.Content>
</Popover.Root>
