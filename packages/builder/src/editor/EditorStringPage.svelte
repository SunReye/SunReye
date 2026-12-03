<!--
  A string's page (ADR 35 *The Strings level*, amended 2026-12-02, #1027): its name, inverter,
  input and losses (and a typed string's layout), its cold open-circuit voltage against its
  input's maximum, red past it, and its modules in order, a row for each roof face, railing side or
  rack field they lie on in turn. Its deletion is in its menu.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Entry, View } from "./editor.ts";
  import EditorStringForm from "./EditorStringForm.svelte";
  import EditorStringRuns from "./EditorStringRuns.svelte";
  import { shownNumber } from "./numbers.ts";
  import type { Wiring } from "./strings.ts";

  let {
    wiring,
    warnings = [],
    onenter,
  }: {
    wiring: Wiring;
    /** The last step's warnings. */
    warnings?: View["warnings"];
    onenter: (entry: Entry) => void;
  } = $props();

  const page = $derived(wiring.page);
  const string = $derived(wiring.strings.find(({ id }) => id === page?.id));

  const cold = $derived(page?.coldVoltage);
  const max = $derived(page?.maxVoltage);
  const over = $derived(cold !== undefined && max !== undefined && cold > max);
  const tone = $derived(over ? "text-destructive" : "text-muted-foreground");

  /** Its cold voltage, against its input's maximum where that is known. */
  const coldWords = (volts: number, limit: number | undefined): string =>
    limit === undefined
      ? m.editor_wire_volts({ volts: shownNumber(volts, 0) })
      : m.editor_string_cold_of({ volts: shownNumber(volts, 0), limit: shownNumber(limit, 0) });
</script>

{#if string !== undefined && page !== undefined}
  <EditorStringForm {string} {wiring} {warnings} {onenter} />
  {#if cold !== undefined}
    <p class="flex min-h-9 items-center gap-3 px-1 text-sm">
      <span class="min-w-0 flex-1">{m.editor_string_cold()}</span>
      <span class={["tabular-nums", tone]}>
        {coldWords(cold, max)}
      </span>
    </p>
  {/if}
  <EditorStringRuns runs={page.runs} />
{/if}
