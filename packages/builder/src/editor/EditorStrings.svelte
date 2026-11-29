<!--
  The Strings level (ADR 34, ADR 35 *The Strings group*, #959, #960): each inverter, under it each
  MPPT input, under each its strings with colour and module count, an input without a string
  saying so; strings on no input under "Ohne Eingang". It is the layout form: the string picked
  shows its values, each set as one undo step, and Wire offers it first. A scene-wired string's
  count, plane and type are its modules'. Its last row counts the modules in no string and selects
  them, and each roof face holding some offers auto-stringing.
-->
<script lang="ts">
  import type { Id, Property } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import ValueRow from "../components/value-row.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry } from "./editor.ts";
  import type { StringRow, Wiring } from "./strings.ts";
  import EditorUnstrung from "./EditorUnstrung.svelte";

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

  const set = (id: Id, property: Property): void => {
    onenter({ ids: [id], ...property });
  };

  const inputsOf = (device: number | undefined): number =>
    wiring.devices.find(({ id }) => id === device)?.inputs ?? 0;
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
    {#if wiring.picked === string.id}
      {@render form(string)}
    {/if}
  </div>
{/snippet}

{#snippet form({ id, values }: StringRow)}
  {@const placed = values.modules.length > 0}
  <div class="flex flex-col gap-1 py-1 pl-5">
    <Input
      aria-label={m.editor_string_name()}
      maxlength={80}
      value={values.name}
      onchange={(event) => {
        set(id, { property: "name", value: event.currentTarget.value });
      }}
    />
    <ValueRow
      edit={{
        kind: "enum",
        name: m.editor_string_inverter(),
        options: wiring.devices.map(({ id: device, name }) => ({ value: device, text: name })),
      }}
      value={values.device ?? 0}
      missing={values.device === undefined}
      onchange={(device) => {
        set(id, { property: "device", value: device });
      }}
    />
    {#if values.device !== undefined}
      <ValueRow
        edit={{
          kind: "enum",
          name: m.editor_string_input(),
          options: Array.from({ length: inputsOf(values.device) }, (_, at) => ({
            value: at + 1,
            text: String(at + 1),
          })),
        }}
        value={values.input ?? 0}
        missing={values.input === undefined}
        onchange={(input) => {
          set(id, { property: "input", value: input });
        }}
      />
    {/if}
    {#if !placed}
      <ValueRow
        edit={{
          kind: "enum",
          name: m.editor_string_module_type(),
          options: wiring.types.map(({ id: type, name }) => ({ value: type, text: name })),
        }}
        value={values.moduleType ?? 0}
        missing={values.moduleType === undefined}
        onchange={(type) => {
          set(id, { property: "moduleType", value: type });
        }}
      />
      <ValueRow
        edit={{
          kind: "number",
          name: m.editor_string_count(),
          unit: "",
          min: 0,
          max: 200,
          step: 1,
        }}
        value={values.count ?? 0}
        missing={values.count === undefined}
        onchange={(count) => {
          set(id, { property: "count", value: count });
        }}
      />
      <ValueRow
        edit={{ kind: "number", name: m.editor_string_tilt(), unit: "°", min: 0, max: 90, step: 1 }}
        value={values.tilt ?? 0}
        missing={values.tilt === undefined}
        onchange={(tilt) => {
          set(id, { property: "tilt", value: tilt });
        }}
      />
      <ValueRow
        edit={{
          kind: "number",
          name: m.editor_string_azimuth(),
          unit: "°",
          min: -180,
          max: 180,
          step: 1,
        }}
        value={values.azimuth ?? 0}
        missing={values.azimuth === undefined}
        onchange={(azimuth) => {
          set(id, { property: "azimuth", value: azimuth });
        }}
      />
    {/if}
    <ValueRow
      edit={{ kind: "number", name: m.editor_string_loss(), unit: "%", min: 0, max: 20, step: 0.5 }}
      value={values.loss}
      onchange={(loss) => {
        set(id, { property: "loss", value: loss });
      }}
    />
    <Button
      variant="ghost"
      size="sm"
      class="justify-start text-destructive"
      onclick={() => {
        onenter({ deleteString: id });
      }}
    >
      <Trash2 />
      {m.editor_string_delete({ name: values.name })}
    </Button>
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
      {#each inverter.inputs as { input, strings } (input)}
        <div class="flex flex-col pl-3">
          <h4 class="px-1 text-xs text-muted-foreground">{m.editor_strings_input({ input })}</h4>
          {#each strings as string (string.id)}
            {@render row(string)}
          {:else}
            <p class="px-1 pl-3 text-sm text-muted-foreground">{m.editor_strings_input_empty()}</p>
          {/each}
        </div>
      {/each}
    </div>
  {/each}
  {#if wiring.unwired.length > 0}
    <div class="flex flex-col gap-1">
      <h3 class="px-1 text-sm font-medium">{m.editor_strings_unwired()}</h3>
      {#each wiring.unwired as string (string.id)}
        {@render row(string)}
      {/each}
    </div>
  {/if}
  <EditorUnstrung {wiring} {onact} />
</section>
