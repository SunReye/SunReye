<!--
  A type entered by hand (ADR 34, #969): one field for each of its form's, a number taking a point
  or a comma; what is missing or not valid is marked, and the type made is handed on. Any kind of
  type's form draws here.
-->
<script lang="ts" generics="Type">
  import { Button } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import EditorChoice from "./EditorChoice.svelte";
  import type { TypeForm } from "./type-forms.ts";

  let {
    form,
    title,
    onmade,
  }: {
    form: TypeForm<Type>;
    title: string;
    onmade: (type: Type) => void;
  } = $props();

  let values: Record<string, string> = $state({});
  let missing: readonly string[] = $state([]);

  function submitted(event: SubmitEvent): void {
    event.preventDefault();

    const made = form.made(values);

    if ("missing" in made) {
      missing = made.missing;

      return;
    }

    values = {};
    missing = [];
    onmade(made.type);
  }
</script>

<form class="flex flex-col gap-2" aria-label={title} onsubmit={submitted}>
  {#each form.fields as field (field.key)}
    {@const invalid = missing.includes(field.key)}
    {#if field.kind === "choice"}
      <EditorChoice
        title={field.label()}
        choices={field.choices.map(({ value, label }) => ({ value, label: label() }))}
        current={values[field.key]}
        onchoose={(chosen) => {
          values[field.key] = chosen;
        }}
      />
    {:else}
      <label class="flex flex-col gap-1 px-1 text-xs font-medium text-muted-foreground">
        {field.kind === "number" ? `${field.label()} (${field.unit})` : field.label()}
        <Input
          inputmode={field.kind === "number" ? "decimal" : "text"}
          aria-invalid={invalid}
          value={values[field.key] ?? ""}
          oninput={(event) => {
            values[field.key] = event.currentTarget.value;
          }}
        />
      </label>
    {/if}
    {#if invalid}
      <p class="px-1 text-xs text-destructive">{m.editor_type_missing()}</p>
    {/if}
  {/each}
  <Button type="submit" size="sm">{m.editor_type_add()}</Button>
</form>
