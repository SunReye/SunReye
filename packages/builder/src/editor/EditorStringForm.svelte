<!--
  A string's values on the Strings level (ADR 34, #959): its name, inverter, input, module type,
  count, plane and losses, each set as one undo step, and its deletion. A scene-wired string's
  count, plane and type are its modules'.
-->
<script lang="ts">
  import type { Property } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import ValueRow from "../components/value-row.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import type { StringRow, Wiring } from "./strings.ts";

  let {
    string,
    wiring,
    onenter,
  }: { string: StringRow; wiring: Wiring; onenter: (entry: Entry) => void } = $props();

  const { id, values } = $derived(string);
  const placed = $derived(values.modules.length > 0);

  const set = (property: Property): void => {
    onenter({ ids: [id], ...property });
  };

  const inputsOf = (device: number | undefined): number =>
    wiring.devices.find(({ id: each }) => each === device)?.inputs ?? 0;
</script>

<div class="flex flex-col gap-1 py-1 pl-5">
  <Input
    aria-label={m.editor_string_name()}
    maxlength={80}
    value={values.name}
    onchange={(event) => {
      set({ property: "name", value: event.currentTarget.value });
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
      set({ property: "device", value: device });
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
        set({ property: "input", value: input });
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
        set({ property: "moduleType", value: type });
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
        set({ property: "count", value: count });
      }}
    />
    <ValueRow
      edit={{ kind: "number", name: m.editor_string_tilt(), unit: "°", min: 0, max: 90, step: 1 }}
      value={values.tilt ?? 0}
      missing={values.tilt === undefined}
      onchange={(tilt) => {
        set({ property: "tilt", value: tilt });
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
        set({ property: "azimuth", value: azimuth });
      }}
    />
  {/if}
  <ValueRow
    edit={{ kind: "number", name: m.editor_string_loss(), unit: "%", min: 0, max: 20, step: 0.5 }}
    value={values.loss}
    onchange={(loss) => {
      set({ property: "loss", value: loss });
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
