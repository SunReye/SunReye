<!--
  The Modules level's module types (ADR 34, #957): the document's, each by its datasheet's name
  and deleted from here unless a field is of it, and the library's others, each added by value.
-->
<script lang="ts">
  import type { Datasheet } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import type { Row } from "./listing.ts";

  let {
    types,
    library,
    onenter,
  }: {
    /** The document's module types, as the level lists them. */
    types: readonly Row[];
    library: readonly Datasheet[];
    onenter: (entry: Entry) => void;
  } = $props();
</script>

<section class="flex flex-col gap-1" aria-label={m.editor_module_types()}>
  <h3 class="text-sm font-medium">{m.editor_module_types()}</h3>
  {#if types.length === 0}
    <p class="text-sm text-muted-foreground">{m.editor_module_types_none()}</p>
  {/if}
  {#each types as type (type.id)}
    <div class="flex items-center justify-between gap-2 pl-3 text-sm">
      <span class="truncate">{type.label}</span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={m.editor_module_type_delete({ name: type.label ?? "" })}
        onclick={() => {
          onenter({ deleteType: type.id });
        }}
      >
        <Trash2 />
      </Button>
    </div>
  {/each}
  {#each library as datasheet (datasheet.name)}
    <Button
      variant="ghost"
      size="sm"
      class="justify-start"
      onclick={() => {
        onenter({ moduleType: datasheet });
      }}
    >
      <Plus />
      {datasheet.name}
    </Button>
  {/each}
</section>
