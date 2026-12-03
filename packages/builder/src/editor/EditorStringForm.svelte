<!--
  A string's values on its page (ADR 34, #959, #1027): its name, inverter, input, module type,
  count, plane and losses, each set as one undo step; its deletion is its menu's. A scene-wired
  string's count, plane and type are its modules'.
-->
<script lang="ts">
  import type { Property } from "@sunreye/scene";
  import { Input } from "@sunreye/ui/input";
  import ValueRow from "../components/value-row.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Entry, View } from "./editor.ts";
  import EditorWarned, { ON_INPUT } from "./EditorWarned.svelte";
  import type { StringRow, Wiring } from "./strings.ts";

  let {
    string,
    wiring,
    warnings = [],
    onenter,
  }: {
    string: StringRow;
    wiring: Wiring;
    /** The last step's warnings: those of its inverter and input stand under them. */
    warnings?: View["warnings"];
    onenter: (entry: Entry) => void;
  } = $props();

  const { id, values } = $derived(string);
  const placed = $derived(values.modules.length > 0);

  const set = (property: Property): void => {
    onenter({ ids: [id], ...property });
  };

  const inputsOf = (device: number | undefined): number =>
    wiring.devices.find(({ id: each }) => each === device)?.inputs ?? 0;
</script>

<div class="flex flex-col gap-1">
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
  <EditorWarned {warnings} ids={[id]} only={ON_INPUT} />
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
</div>
