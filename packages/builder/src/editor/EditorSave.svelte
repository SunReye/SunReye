<!--
  The document's controls (ADR 35 *Layout*, #1019): undo, redo and Save, at the canvas's top right.
  Save is the filled button only while a step is unsaved, and reads "Gespeichert" otherwise; its
  popover holds the day the layout applies from, what the last Save kept and its warnings, or why
  it was not kept, which opens it.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Redo2 from "@lucide/svelte/icons/redo-2";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import { Button } from "@sunreye/ui/button";
  import * as Popover from "@sunreye/ui/popover";
  import DateField from "../components/date-field.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { layout } from "./layout.svelte.ts";
  import { unkeptWords } from "./words.ts";

  let {
    view,
    refusal,
    both = false,
    onact,
    onday,
  }: {
    view: View;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    /** The Plan and the 3D camera side by side: the views' button stands mid-canvas. */
    both?: boolean;
    onact: (action: Action) => void;
    onday: (day: string) => void;
  } = $props();

  let open = $state(false);

  /** Left of the views' button at the top right, until the view bar takes it down (#1020); on a
   * phone, under the row of the level button and the views. */
  const place = $derived(
    layout.phone
      ? { top: "64px", right: "12px" }
      : { top: "12px", right: both ? "calc(50% + 68px)" : "13.5rem" },
  );

  /** Today where the person is, as a day field holds it. */
  function today(): string {
    const now = new Date();

    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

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

<div
  class="canvas-chip absolute z-10 flex items-center gap-0.5 rounded-md p-0.5 ring-1 ring-border/60 elevation-1"
  style:top={place.top}
  style:right={place.right}
  role="group"
  aria-label={m.editor_document()}
>
  {#if !layout.phone}
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={m.builder_undo()}
      onclick={() => {
        onact("undo");
      }}
    >
      <Undo2 />
    </Button>
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={m.editor_redo()}
      onclick={() => {
        onact("redo");
      }}
    >
      <Redo2 />
    </Button>
    <span aria-hidden="true" class="mx-0.5 h-6 w-px bg-border"></span>
  {/if}
  {#if view.unsaved}
    <span role="status" aria-label={m.editor_unsaved()} class="sr-only"></span>
  {/if}
  <Button
    variant={view.unsaved ? "default" : "ghost"}
    size="lg"
    disabled={view.saving || !view.unsaved}
    onclick={() => {
      onact("save");
    }}
  >
    {view.unsaved ? m.builder_save() : m.editor_saved()}
  </Button>
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        <Button {...props} variant="ghost" size="icon-lg" aria-label={m.editor_save_options()}>
          <ChevronDown />
        </Button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content align="end" variant="canvas-chip" class="w-72 gap-2">
      {#if layout.phone}
        <!-- A phone's canvas has undo of its own; redo is here (ADR 35). -->
        <Button
          variant="ghost"
          size="sm"
          class="justify-start"
          onclick={() => {
            onact("redo");
          }}
        >
          <Redo2 />
          {m.editor_redo()}
        </Button>
      {/if}
      <DateField
        variant="compact"
        canvas
        label={m.editor_applies_from()}
        value={view.day}
        shortcut={{ text: m.editor_today(), value: today() }}
        onchange={onday}
      />
      {#if view.kept !== undefined}
        <p aria-live="polite" class="text-sm text-muted-foreground">
          {m.editor_saved_from({ day: new Date(view.kept.appliesFrom).toLocaleDateString() })}
        </p>
        {#each view.kept.warnings as warning (warning)}
          <p role="alert" class="text-sm text-warning">{warning}</p>
        {/each}
      {/if}
      {#if unkept !== undefined}
        <p role="alert" class="text-sm text-destructive">{unkept}</p>
      {/if}
    </Popover.Content>
  </Popover.Root>
</div>
