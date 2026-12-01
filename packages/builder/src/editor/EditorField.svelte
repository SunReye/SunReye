<!--
  A module field in the inspector (ADR 31, ADR 35, #958, #992): what it lies on, a roof face or a
  railing side, its module type, the orientation a new module takes, and its removal. Each is one
  undo step.
-->
<script lang="ts">
  import type { Orientation } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import type { Inspected } from "./picking.ts";
  import { orientationChoices, placeWords } from "./words.ts";

  let {
    one,
    types,
    lies,
    onenter,
    onact,
  }: {
    one: Inspected;
    /** The document's module types. */
    types: View["types"];
    /** What the field lies on. */
    lies?: View["lies"];
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();

  const orientation = $derived(one.values?.kind === "moduleField" ? one.values.orientation : "");
  const moduleType = $derived(one.values?.kind === "moduleField" ? one.values.moduleType : 0);

  const isOrientation = (value: string): value is Orientation =>
    value === "portrait" || value === "landscape";

  function oriented(chosen: string): void {
    if (isOrientation(chosen)) onenter({ ids: [one.id], property: "orientation", value: chosen });
  }

  function typed(chosen: string): void {
    if (chosen !== "") onenter({ ids: [one.id], property: "moduleType", value: Number(chosen) });
  }
</script>

{#if lies !== undefined}
  <p class="px-1 text-sm text-muted-foreground">{m.editor_field_on()}: {placeWords(lies)}</p>
{/if}
<EditorChoice
  title={m.editor_field_module_type()}
  choices={types.map(({ id, name }) => ({ value: String(id), label: name }))}
  current={String(moduleType)}
  onchoose={typed}
/>
<EditorChoice
  title={m.editor_orientation_new()}
  choices={orientationChoices()}
  current={orientation}
  onchoose={oriented}
/>
<Button
  variant="outline"
  size="sm"
  class="justify-start"
  onclick={() => {
    onact("delete");
  }}
>
  {m.editor_field_clear()}
</Button>
