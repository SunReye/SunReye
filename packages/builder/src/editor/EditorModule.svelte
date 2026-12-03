<!--
  A module in the inspector (ADR 31, ADR 35, #958, #960, #969, #971): its orientation, its
  string and its place in it, its optimizer or micro-inverter. Each is one undo step; its removal is the ⋯.
-->
<script lang="ts">
  import type { Orientation } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import type { Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import EditorDevice from "./EditorDevice.svelte";
  import EditorFact from "./EditorFact.svelte";
  import EditorWarned, { ON_STRING } from "./EditorWarned.svelte";
  import { orientationChoices } from "./words.ts";
  import type { Inspected } from "./picking.ts";
  import type { Restring } from "./shelled.ts";

  let {
    one,
    restring,
    warnings = [],
    devices,
    onenter,
  }: {
    one: Inspected;
    /** The module selected: its string and those it may join. */
    restring: Restring | undefined;
    /** The last step's warnings: those of its string stand under it. */
    warnings?: View["warnings"];
    /** The module's device and the types it may take. */
    devices?: View["devices"]["one"];
    onenter: (entry: Entry) => void;
  } = $props();

  const orientation = $derived(one.values?.kind === "module" ? one.values.orientation : "");

  const NONE = "none";
  const NEW = "new";

  const isOrientation = (value: string): value is Orientation =>
    value === "portrait" || value === "landscape";

  /** The module's string chosen: none unwires it, a string or a new one wires it in. */
  function strung(chosen: string): void {
    if (chosen === NONE) onenter({ unwire: [one.id] });
    else if (chosen !== "")
      onenter({ wire: [one.id], into: chosen === NEW ? NEW : Number(chosen) });
  }

  function oriented(chosen: string): void {
    if (isOrientation(chosen)) onenter({ ids: [one.id], property: "orientation", value: chosen });
  }
</script>

<EditorChoice
  title={m.editor_orientation()}
  choices={orientationChoices()}
  current={orientation}
  onchoose={oriented}
/>
{#if restring !== undefined}
  <EditorChoice
    title={m.editor_module_string()}
    choices={[
      { value: NONE, label: m.editor_module_string_none() },
      ...restring.strings.map(({ id, name }) => ({ value: String(id), label: name })),
      { value: NEW, label: m.editor_module_string_new() },
    ]}
    current={restring.string === undefined ? NONE : String(restring.string)}
    onchoose={strung}
  />
  {#if restring.place !== undefined}
    <EditorFact
      label={m.editor_module_place()}
      value={m.editor_module_place_value({ at: restring.place.at, of: restring.place.of })}
    />
  {/if}
{/if}
<!-- Its string's warnings, under its string where it has the choice. -->
<EditorWarned {warnings} ids={[one.id]} only={ON_STRING} />
<EditorDevice {one} {devices} {onenter} />
