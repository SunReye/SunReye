<!--
  What several modules, fields or rack fields share (ADR 35 *The inspector*, #1026): their module
  type, their orientation, a rack field's rows, tilt and spacing. Each is one `set` of every id,
  one undo step; "gemischt" where they differ.
-->
<script lang="ts">
  import type { Id, Orientation } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import type { Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import EditorSharedNumber from "./EditorSharedNumber.svelte";
  import type { Shared } from "./shared.ts";
  import { orientationChoices } from "./words.ts";

  let {
    shared,
    types,
    onenter,
  }: {
    shared: Extract<Shared, { readonly kind: "module" | "moduleField" | "rackField" }>;
    /** The document's module types. */
    types: View["types"];
    onenter: (entry: Entry) => void;
  } = $props();

  const ids: readonly Id[] = $derived(shared.ids);

  const isOrientation = (value: string): value is Orientation =>
    value === "portrait" || value === "landscape";
</script>

{#if shared.kind !== "module"}
  <EditorChoice
    title={m.editor_field_module_type()}
    choices={types.map(({ id, name }) => ({ value: String(id), label: name }))}
    current={shared.moduleType.value === undefined ? undefined : String(shared.moduleType.value)}
    mixed={shared.moduleType.mixed}
    onchoose={(chosen) => {
      if (chosen !== "") onenter({ ids, property: "moduleType", value: Number(chosen) });
    }}
  />
{/if}
<EditorChoice
  title={shared.kind === "moduleField" ? m.editor_orientation_new() : m.editor_orientation()}
  choices={orientationChoices()}
  current={shared.orientation.value}
  mixed={shared.orientation.mixed}
  onchoose={(chosen) => {
    if (isOrientation(chosen)) onenter({ ids, property: "orientation", value: chosen });
  }}
/>
{#if shared.kind === "rackField"}
  <EditorChoice
    title={m.editor_rack_rows()}
    choices={[
      { value: "single", label: m.editor_rack_single() },
      { value: "pairs", label: m.editor_rack_back_to_back() },
    ]}
    current={shared.backToBack.value === undefined
      ? undefined
      : shared.backToBack.value
        ? "pairs"
        : "single"}
    mixed={shared.backToBack.mixed}
    onchoose={(chosen) => {
      if (chosen !== "") onenter({ ids, property: "backToBack", value: chosen === "pairs" });
    }}
  />
  <EditorSharedNumber
    label={m.editor_field_tilt()}
    same={shared.tilt}
    digits={1}
    unit="°"
    ontype={(value) => {
      onenter({ ids, property: "tilt", value });
    }}
  />
  <EditorSharedNumber
    label={m.editor_field_spacing()}
    same={shared.spacing}
    digits={2}
    unit="m"
    ontype={(value) => {
      onenter({ ids, property: "spacing", value });
    }}
  />
{/if}
