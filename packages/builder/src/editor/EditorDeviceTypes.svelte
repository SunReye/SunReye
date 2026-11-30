<!--
  The Modules level's device types of one kind (ADR 34, #969, #971): the document's, each by its
  maker and model and deleted from here unless a device is of it, the library's others, each added
  by value, and one entered by hand, as no catalogue entry is bundled. Optimizers and
  micro-inverters each have a section.
-->
<script lang="ts" generics="Type extends { readonly maker: string; readonly model: string }">
  import { Button } from "@sunreye/ui/button";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorTypeForm from "./EditorTypeForm.svelte";
  import type { TypeRow } from "./optimizing.ts";
  import type { TypeForm } from "./type-forms.ts";

  let {
    title,
    none,
    types,
    library,
    form,
    entry,
    onenter,
  }: {
    /** The section's heading: the kind of device. */
    title: string;
    /** What it says where the document has no type of it. */
    none: string;
    types: readonly TypeRow[];
    library: readonly Type[];
    form: TypeForm<Type>;
    /** The entry that adds a type of this kind by value. */
    entry: (type: Type) => Entry;
    onenter: (entry: Entry) => void;
  } = $props();

  let byHand = $state(false);
</script>

<section class="flex flex-col gap-1" aria-label={title}>
  <h3 class="text-sm font-medium">{title}</h3>
  {#if types.length === 0}
    <p class="text-sm text-muted-foreground">{none}</p>
  {/if}
  {#each types as type (type.id)}
    <div class="flex items-center justify-between gap-2 pl-3 text-sm">
      <span class="truncate">{type.name}</span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={m.editor_module_type_delete({ name: type.name })}
        onclick={() => {
          onenter({ deleteType: type.id });
        }}
      >
        <Trash2 />
      </Button>
    </div>
  {/each}
  {#each library as datasheet (`${datasheet.maker} ${datasheet.model}`)}
    <Button
      variant="ghost"
      size="sm"
      class="justify-start"
      onclick={() => {
        onenter(entry(datasheet));
      }}
    >
      <Plus />
      {datasheet.maker}
      {datasheet.model}
    </Button>
  {/each}
  <Button
    variant="ghost"
    size="sm"
    class="justify-start"
    aria-expanded={byHand}
    onclick={() => {
      byHand = !byHand;
    }}
  >
    <Plus />
    {m.editor_type_by_hand()}
  </Button>
  {#if byHand}
    <EditorTypeForm
      {form}
      {title}
      onmade={(made) => {
        byHand = false;
        onenter(entry(made));
      }}
    />
  {/if}
</section>
