<!--
  What Save's options popover holds (ADR 35 *Layout*, #1019, #1029): on a phone redo, the day the
  layout applies from, what the last Save kept and its warnings, and why a Save was not kept.
-->
<script lang="ts">
  import Redo2 from "@lucide/svelte/icons/redo-2";
  import { Button } from "@sunreye/ui/button";
  import DateField from "../components/date-field.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { layout } from "./layout.svelte.ts";

  let {
    view,
    unkept,
    onact,
    onday,
  }: {
    view: View;
    /** Why the last Save was not kept, in words. */
    unkept: string | undefined;
    onact: (action: Action) => void;
    onday: (day: string) => void;
  } = $props();

  /** Today where the person is, as a day field holds it. */
  function today(): string {
    const now = new Date();

    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }
</script>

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
