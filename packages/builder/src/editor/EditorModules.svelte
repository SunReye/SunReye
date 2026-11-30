<!--
  A module's, a field's and a roof face's modules in the inspector (ADR 31, ADR 35, #958): a
  module's orientation, its string (#960), its optimizer (#969) and its removal; an optimizer's
  type and its removal; a field's module type, the orientation a new module takes, and its
  removal; a face's laying (EditorFill), Fill face and Clear face. Each is one undo step.
-->
<script lang="ts">
  import type { Orientation } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import EditorFill from "./EditorFill.svelte";
  import { orientationChoices } from "./words.ts";
  import type { Inspected } from "./picking.ts";
  import type { Optimized } from "./optimizing.ts";
  import type { Restring } from "./shelled.ts";

  let {
    one,
    types,
    fill,
    laying,
    restring,
    optimized,
    onenter,
    onact,
  }: {
    one: Inspected;
    /** The document's module types. */
    types: View["types"];
    /** What the face selected offers; none for anything else. */
    fill: View["fill"];
    /** What new modules are laid by. */
    laying: View["laying"];
    /** The module selected: its string and those it may join. */
    restring: Restring | undefined;
    /** The module or optimizer selected: its optimizer and the types it may take. */
    optimized?: Optimized | undefined;
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();

  const values = $derived(one.values);

  const ORIENTATIONS = $derived(orientationChoices());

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

  /** The module's optimizer chosen: none takes it off, a type changes it or attaches one. */
  function optimizedTo(chosen: string): void {
    const optimizer = optimized?.optimizer;

    if (chosen === NONE) {
      if (optimizer !== undefined) onenter({ detach: optimizer });
    } else if (chosen !== "") {
      const type = Number(chosen);

      onenter(
        optimizer === undefined
          ? { attach: [one.id], type }
          : { ids: [optimizer], property: "optimizerType", value: type },
      );
    }
  }

  const typeChoices = (taken: Optimized["types"]): { value: string; label: string }[] =>
    taken.map(({ id, name }) => ({ value: String(id), label: name }));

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
  {#if optimized !== undefined}
    <EditorChoice
      title={m.editor_module_optimizer()}
      choices={[
        { value: NONE, label: m.editor_module_optimizer_none() },
        ...typeChoices(optimized.types),
      ]}
      current={optimized.type === undefined ? NONE : String(optimized.type)}
      onchoose={optimizedTo}
    />
  {/if}
  {@render button(m.editor_module_remove(), "delete")}
{:else if values?.kind === "optimizer"}
  {#if optimized !== undefined}
    <EditorChoice
      title={m.editor_optimizer_type()}
      choices={typeChoices(optimized.types)}
      current={String(values.type)}
      onchoose={optimizedTo}
    />
  {/if}
  {@render button(m.editor_optimizer_detach(), "delete")}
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
  <EditorFill {laying} {fill} {onenter} />
  {@render button(m.editor_menu_fill_face(), "fillFace")}
  {#if fill.clear}
    {@render button(m.editor_menu_clear_face(), "clearFace")}
  {/if}
{/if}
