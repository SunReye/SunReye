<!--
  A string's page (ADR 35 *The Strings level*, amended 2026-12-02, #1027): its name, inverter,
  input and losses (and a typed string's layout), its cold open-circuit voltage against its
  input's maximum, red past it, and its modules in order, a row for each roof face, railing side or
  rack field they lie on in turn. Its deletion is in its menu.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorStringForm from "./EditorStringForm.svelte";
  import { shownNumber } from "./numbers.ts";
  import type { Wiring } from "./strings.ts";
  import { placeWords } from "./words.ts";

  let { wiring, onenter }: { wiring: Wiring; onenter: (entry: Entry) => void } = $props();

  const page = $derived(wiring.page);
  const string = $derived(wiring.strings.find(({ id }) => id === page?.id));

  const cold = $derived(page?.coldVoltage);
  const max = $derived(page?.maxVoltage);
  const over = $derived(cold !== undefined && max !== undefined && cold > max);

  /** Its cold voltage, against its input's maximum where that is known. */
  const coldWords = (volts: number, limit: number | undefined): string =>
    limit === undefined
      ? m.editor_wire_volts({ volts: shownNumber(volts, 0) })
      : m.editor_string_cold_of({ volts: shownNumber(volts, 0), limit: shownNumber(limit, 0) });
</script>

{#if string !== undefined && page !== undefined}
  <EditorStringForm {string} {wiring} {onenter} />
  {#if cold !== undefined}
    <p class="flex min-h-9 items-center gap-3 px-1 text-sm">
      <span class="min-w-0 flex-1">{m.editor_string_cold()}</span>
      <span class={["tabular-nums", over ? "text-destructive" : "text-muted-foreground"]}>
        {coldWords(cold, max)}
      </span>
    </p>
  {/if}
  {#if page.runs.length > 0}
    <div class="flex flex-col" role="group" aria-label={m.editor_string_order()}>
      <h3 class="px-1 pt-1 pb-1 text-xs font-medium text-muted-foreground">
        {m.editor_string_order()}
      </h3>
      {#each page.runs as run (run.from)}
        <p class="flex min-h-9 items-center gap-3 px-1 text-sm touch:min-h-11">
          <span class="w-16 shrink-0 tabular-nums">
            {m.editor_string_run({ from: run.from, to: run.to })}
          </span>
          <span class="min-w-0 flex-1 truncate text-muted-foreground">{placeWords(run)}</span>
        </p>
      {/each}
    </div>
  {/if}
{/if}
