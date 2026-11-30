<!--
  The Modules level's optimizer types (ADR 34, #969): the document's, each by its maker and model
  and deleted from here unless an optimizer is of it, the library's others, each added by value,
  and one entered by hand, as no catalogue entry is bundled.
-->
<script lang="ts">
  import type { OptimizerType } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorTypeForm from "./EditorTypeForm.svelte";
  import type { TypeRow } from "./optimizing.ts";
  import { OPTIMIZER_FORM } from "./type-forms.ts";

  let {
    types,
    library,
    onenter,
  }: {
    types: readonly TypeRow[];
    library: readonly OptimizerType[];
    onenter: (entry: Entry) => void;
  } = $props();

  let byHand = $state(false);
</script>

<section class="flex flex-col gap-1" aria-label={m.editor_optimizer_types()}>
  <h3 class="text-sm font-medium">{m.editor_optimizer_types()}</h3>
  {#if types.length === 0}
    <p class="text-sm text-muted-foreground">{m.editor_optimizer_types_none()}</p>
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
        onenter({ optimizerType: datasheet });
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
      form={OPTIMIZER_FORM}
      title={m.editor_optimizer_types()}
      onmade={(optimizerType) => {
        byHand = false;
        onenter({ optimizerType });
      }}
    />
  {/if}
</section>
