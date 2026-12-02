<!--
  The inspector's foot (ADR 35 *Zones*, #928): redo, the unsaved-changes dot, the day the layout
  applies from and Save; under them what the last Save's answer kept, its warnings, or why it was
  not kept.
-->
<script lang="ts">
  import Redo2 from "@lucide/svelte/icons/redo-2";
  import { Button } from "@sunreye/ui/button";
  import DateField from "../components/date-field.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { unkeptWords } from "./words.ts";

  let {
    view,
    refusal,
    onact,
    onday,
  }: {
    view: View;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    onact: (action: Action) => void;
    onday: (day: string) => void;
  } = $props();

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
</script>

<div class="flex flex-col gap-2 border-t border-border/60 p-3">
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
  <div class="flex items-center gap-1.5">
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={m.editor_redo()}
      onclick={() => {
        onact("redo");
      }}
    >
      <Redo2 />
    </Button>
    {#if view.unsaved}
      <span role="status" aria-label={m.editor_unsaved()} class="size-2 rounded-full bg-primary"
      ></span>
    {/if}
    <DateField
      variant="compact"
      canvas
      class="ml-auto"
      label={m.editor_applies_from()}
      value={view.day}
      shortcut={{ text: m.editor_today(), value: today() }}
      onchange={onday}
    />
    <Button
      size="sm"
      disabled={view.saving}
      onclick={() => {
        onact("save");
      }}
    >
      {m.builder_save()}
    </Button>
  </div>
</div>
