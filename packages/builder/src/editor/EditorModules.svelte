<!--
  A module's, a field's and a roof face's modules in the inspector (ADR 31, ADR 35, #958): a
  module's orientation, its string (#960) and its removal; a field's module type, the orientation a new module takes,
  and its removal; a face's laying and its Fill face and Clear face (EditorFill). Each is one undo
  step.
-->
<script lang="ts">
  import type { Orientation } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import EditorFill from "./EditorFill.svelte";
  import type { Inspected } from "./picking.ts";
  import type { TypeName } from "./strings.ts";
  import type { Restring } from "./shelled.ts";
  import type { FaceFill } from "./surfaces.ts";

  let {
    one,
    types,
    fill,
    laying,
    restring,
    onenter,
    onact,
  }: {
    one: Inspected;
    /** The document's module types. */
    types: readonly TypeName[];
    /** What the face selected offers; none for anything else. */
    fill: FaceFill | undefined;
    /** What new modules are laid by. */
    laying: View["laying"];
    /** The module selected: its string and those it may join. */
    restring: Restring | undefined;
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();

  const values = $derived(one.values);

  const ORIENTATIONS = $derived([
    { value: "portrait", label: m.editor_orientation_portrait() },
    { value: "landscape", label: m.editor_orientation_landscape() },
  ]);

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

{#snippet button(label: string, action: Action)}
  <Button
    variant="outline"
    size="sm"
    class="justify-start"
    onclick={() => {
      onact(action);
    }}
  >
    {label}
  </Button>
{/snippet}

{#if values?.kind === "module"}
  <EditorChoice
    title={m.editor_orientation()}
    choices={ORIENTATIONS}
    current={values.orientation}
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
  {/if}
  {@render button(m.editor_module_remove(), "delete")}
{:else if values?.kind === "moduleField"}
  <EditorChoice
    title={m.editor_field_module_type()}
    choices={types.map(({ id, name }) => ({ value: String(id), label: name }))}
    current={String(values.moduleType)}
    onchoose={(chosen) => {
      if (chosen !== "") onenter({ ids: [one.id], property: "moduleType", value: Number(chosen) });
    }}
  />
  <EditorChoice
    title={m.editor_orientation_new()}
    choices={ORIENTATIONS}
    current={values.orientation}
    onchoose={oriented}
  />
  {@render button(m.editor_field_clear(), "delete")}
{:else if fill !== undefined}
  <EditorFill {laying} {fill} {onenter} {onact} />
{/if}
