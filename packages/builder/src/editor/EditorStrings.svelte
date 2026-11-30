<!--
  The Strings level (ADR 34, ADR 35 *The Strings group*, #959, #960): each inverter, under it each
  MPPT input, under each its strings with colour and module count, an input without a string
  saying so; strings on no input under "Ohne Eingang". It is the layout form: the string picked
  shows its values, each set as one undo step, and Wire offers it first. A scene-wired string's
  count, plane and type are its modules'. Its last rows count the modules in no string and select
  them, offer auto-stringing for each roof face holding some, and count the optimizers on such
  modules with the limits they are over. The AC circuits follow (#972).
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry } from "./editor.ts";
  import type { StringRow, Wiring } from "./strings.ts";
  import EditorChecks from "./EditorChecks.svelte";
  import EditorCircuits from "./EditorCircuits.svelte";
  import EditorStringForm from "./EditorStringForm.svelte";
  import EditorUnwired from "./EditorUnwired.svelte";

  let {
    wiring,
    onact,
    onenter,
    onselect,
  }: {
    wiring: Wiring;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    /** A string's row clicked: it is picked, or let go. */
    onselect: (id: Id) => void;
  } = $props();
</script>

{#snippet row(string: StringRow)}
  <div class="flex flex-col">
    <Button
      variant="ghost"
      size="sm"
      class="justify-start gap-2"
      aria-expanded={wiring.picked === string.id}
      onclick={() => {
        onselect(string.id);
      }}
    >
      <span class="size-3 shrink-0 rounded-full" style:background={string.colour}></span>
      <span class="truncate">{string.values.name}</span>
      {#if string.count !== undefined}
        <span class="ml-auto text-muted-foreground tabular-nums">
          {m.editor_string_modules({ count: string.count })}
        </span>
      {/if}
    </Button>
    <EditorChecks checks={string.checks} {wiring} />
    {#if wiring.picked === string.id}
      <EditorStringForm {string} {wiring} {onenter} />
    {/if}
  </div>
{/snippet}

<section class="flex flex-col gap-2" aria-label={m.editor_strings()}>
  <Button
    variant="outline"
    size="sm"
    class="justify-start"
    onclick={() => {
      onenter({ addString: m.editor_string_named({ number: wiring.strings.length + 1 }) });
    }}
  >
    <Plus />
    {m.editor_strings_add()}
  </Button>
  {#each wiring.inverters as inverter (inverter.device)}
    <div class="flex flex-col gap-1">
      <h3 class="px-1 text-sm font-medium">{inverter.name}</h3>
      {#each inverter.inputs as { input, strings, checks } (input)}
        <div class="flex flex-col pl-3">
          <h4 class="px-1 text-xs text-muted-foreground">{m.editor_strings_input({ input })}</h4>
          <EditorChecks {checks} {wiring} />
          {#each strings as string (string.id)}
            {@render row(string)}
          {:else}
            <p class="px-1 pl-3 text-sm text-muted-foreground">{m.editor_strings_input_empty()}</p>
          {/each}
        </div>
      {/each}
    </div>
  {/each}
  {#if wiring.onNoInput.length > 0}
    <div class="flex flex-col gap-1">
      <h3 class="px-1 text-sm font-medium">{m.editor_strings_on_no_input()}</h3>
      {#each wiring.onNoInput as string (string.id)}
        {@render row(string)}
      {/each}
    </div>
  {/if}
  <EditorUnwired {wiring} {onact} />
  {#if wiring.unstrungOptimizers.length > 0}
    <div class="flex flex-col">
      <p class="flex h-8 items-center gap-2 px-3 text-sm">
        <span class="size-3 shrink-0 rounded-full bg-muted-foreground"></span>
        {m.editor_strings_unstrung_optimizers({ count: wiring.unstrungOptimizers.length })}
      </p>
      <EditorChecks checks={wiring.unstrungOptimizerChecks} {wiring} />
    </div>
  {/if}
</section>
<EditorCircuits {wiring} {onact} {onenter} {onselect} />
