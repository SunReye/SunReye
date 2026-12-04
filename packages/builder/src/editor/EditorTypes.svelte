<!-- A type section on the Modules level (ADRs 34, 35). -->
<script lang="ts" generics="Type">
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import ChoicePicker from "../components/choice-picker.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorTypeForm from "./EditorTypeForm.svelte";
  import type { TypeForm } from "./type-forms.ts";

  let {
    title,
    add,
    none,
    types,
    options,
    form,
    entry,
    onenter,
  }: {
    title: string;
    add: string;
    none: string;
    types: readonly { readonly id: Id; readonly name: string }[];
    options: readonly { readonly value: Type; readonly label: string }[];
    form: TypeForm<Type>;
    entry: (type: Type) => Entry;
    onenter: (entry: Entry) => boolean | void;
  } = $props();

  let adding = $state(false);
  let manual = $state(false);

  function open(): void {
    manual = options.length === 0;
    adding = true;
  }

  function made(type: Type): boolean {
    if (onenter(entry(type)) === false) return false;

    adding = false;

    return true;
  }
</script>

<section class="flex flex-col gap-1" aria-label={title}>
  <div class="flex flex-wrap items-center justify-between gap-1">
    <h3 class="text-sm font-medium">{title}</h3>
    <Button
      variant="outline"
      size="sm"
      aria-label={add}
      aria-haspopup="dialog"
      aria-expanded={adding}
      onclick={open}
    >
      <Plus data-icon="inline-start" />
      {m.editor_type_action_add()}
    </Button>
  </div>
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
</section>

<ChoicePicker bind:open={adding} label={add} {options} onchoose={(type) => onenter(entry(type))}>
  {#snippet layout(wheel)}
    {#if manual}
      <h3 class="pb-3 text-center text-sm font-medium">{add}</h3>
      <EditorTypeForm {form} title={add} onmade={made} />
      {#if options.length > 0}
        <Button variant="ghost" size="sm" class="mt-2 w-full" onclick={() => (manual = false)}>
          {m.editor_type_from_catalogue()}
        </Button>
      {/if}
    {:else}
      {@render wheel()}
      <Button variant="ghost" size="sm" class="mt-2 w-full" onclick={() => (manual = true)}>
        {m.editor_type_by_hand()}
      </Button>
    {/if}
  {/snippet}
</ChoicePicker>
