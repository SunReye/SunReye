<!--
  A type entered by hand (ADR 34, #969): one field for each of its form's, a number taking a point
  or a comma; what is missing or not valid is marked, and the type made is handed on. Any kind of
  type's form draws here.
-->
<script lang="ts" generics="Type">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import EditorFormField from "./EditorFormField.svelte";
  import type { TypeForm } from "./type-forms.ts";

  let {
    form,
    title,
    onmade,
  }: {
    form: TypeForm<Type>;
    title: string;
    onmade: (type: Type) => boolean;
  } = $props();

  let values: Record<string, string> = $state({});
  let missing: readonly string[] = $state([]);
  let refused = $state(false);

  function submitted(event: SubmitEvent): void {
    event.preventDefault();

    refused = false;
    const made = form.made(values);

    if ("missing" in made) {
      missing = made.missing;

      return;
    }

    missing = [];
    refused = !onmade(made.type);

    if (!refused) values = {};
  }
</script>

<form class="flex flex-col gap-2" aria-label={title} onsubmit={submitted}>
  {#each form.fields as field (field.key)}
    <EditorFormField
      {field}
      value={values[field.key]}
      invalid={missing.includes(field.key)}
      onchange={(value) => {
        values[field.key] = value;
        refused = false;
      }}
    />
  {/each}
  {#if refused}
    <p role="alert" class="text-sm text-destructive">{m.editor_type_check_datasheet()}</p>
  {/if}
  <Button type="submit" size="sm">{m.editor_type_add()}</Button>
</form>
