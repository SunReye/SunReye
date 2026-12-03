<!--
  The Strings level (ADR 35 *The Strings level*, amended 2026-12-02, #959, #960, #1027): each
  string under its inverter input, with its colour, its module count and its cold open-circuit
  voltage; strings on no input under "Ohne Eingang". A row selects its string, whose page opens:
  nothing unfolds in the list. Then the modules in no string by roof face, with auto-stringing
  (EditorUnwired), and the AC circuits (#972).
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import type { Marked } from "./row-groups.ts";
  import type { StringRow, Wiring } from "./strings.ts";
  import EditorChecks from "./EditorChecks.svelte";
  import EditorCircuits from "./EditorCircuits.svelte";
  import EditorListRow from "./EditorListRow.svelte";
  import EditorUnwired from "./EditorUnwired.svelte";
  import { shownNumber } from "./numbers.ts";

  let {
    wiring,
    warnings = [],
    marked,
    onact,
    onenter,
    onselect,
    onhover = () => {},
  }: {
    wiring: Wiring;
    /** The last step's warnings: a string's stand under its row. */
    warnings?: View["warnings"];
    /** What Back came from: its row stays marked beside the string picked. */
    marked: Marked;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    /** A string's row clicked: it is selected and its page opens. */
    onselect: (id: StringRow["id"]) => void;
    /** The pointer is over a string's row, or off it. */
    onhover?: (id: StringRow["id"] | undefined) => void;
  } = $props();

  /** Its module count and cold open-circuit voltage, each where known. */
  function factOf({ count, values }: StringRow): string | undefined {
    if (count === undefined || values.coldVoltage === undefined) return count?.toString();

    return m.editor_strings_fact({ count, volts: shownNumber(values.coldVoltage, 0) });
  }

  /** The inputs that hold a string or are over a limit: an empty input takes no room. */
  const inputs = $derived(
    wiring.inverters.flatMap(({ name, inputs: all }) =>
      all.flatMap((input) =>
        input.strings.length > 0 || input.checks !== undefined ? [{ name, ...input }] : [],
      ),
    ),
  );
</script>

{#snippet row(string: StringRow)}
  <EditorListRow
    label={string.values.name}
    fact={factOf(string)}
    dot={string.colour}
    marked={wiring.picked === string.id || marked.includes(string.id)}
    onclick={() => {
      onselect(string.id);
    }}
    onhover={(over) => {
      onhover(over ? string.id : undefined);
    }}
  />
  <EditorChecks checks={string.checks} {wiring} {warnings} about={[string.id]} />
{/snippet}

{#snippet group(title: string, strings: readonly StringRow[], checks?: StringRow["checks"])}
  <div class="flex flex-col gap-0.5" role="group" aria-label={title}>
    <h3 class="px-3 pt-1 pb-1 text-xs font-medium text-muted-foreground">{title}</h3>
    <EditorChecks {checks} {wiring} />
    {#each strings as string (string.id)}
      {@render row(string)}
    {/each}
  </div>
{/snippet}

<section class="flex flex-col gap-3" aria-label={m.editor_strings()}>
  {#each inputs as { name, input, strings, checks } (`${name}:${input}`)}
    {@render group(m.editor_strings_input({ inverter: name, input }), strings, checks)}
  {/each}
  {#if wiring.onNoInput.length > 0}
    {@render group(m.editor_strings_on_no_input(), wiring.onNoInput)}
  {/if}
  <EditorUnwired {wiring} {onact} />
</section>
<EditorCircuits {wiring} {marked} {onact} {onenter} {onselect} {onhover} />
