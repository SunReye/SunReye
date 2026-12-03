<!--
  A module's, a field's and a roof face's modules in the inspector (ADR 31, ADR 35, #958, #988): a
  module (EditorModule), a field (EditorField), a rack field's recipe (EditorRack), or a face's or
  railing side's laying and fill (EditorFilling). Each is one undo step.
-->
<script lang="ts">
  import type { Entry, Action, View } from "./editor.ts";
  import EditorField from "./EditorField.svelte";
  import EditorFilling from "./EditorFilling.svelte";
  import EditorModule from "./EditorModule.svelte";
  import EditorRack from "./EditorRack.svelte";
  import type { Inspected } from "./picking.ts";
  import type { Restring } from "./shelled.ts";

  let {
    one,
    types,
    fill,
    laying,
    restring,
    warnings = [],
    lies,
    devices,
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
    /** The last step's warnings: the module's string shows its own under it. */
    warnings?: View["warnings"];
    /** The field selected: what it lies on. */
    lies?: View["lies"];
    /** The module, optimizer or micro-inverter selected: its device and the types it may take. */
    devices?: View["devices"]["one"];
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();

  const kind = $derived(one.values?.kind);
  const rack = $derived(one.values?.kind === "rackField" ? one.values : undefined);
</script>

{#if kind === "module"}
  <EditorModule {one} {restring} {warnings} {devices} {onenter} />
{:else if kind === "moduleField"}
  <EditorField {one} {types} {lies} {onenter} />
{:else if rack !== undefined}
  <EditorRack id={one.id} {rack} {types} {onenter} />
{:else if fill !== undefined}
  <EditorFilling {fill} {laying} {onenter} {onact} />
{/if}
