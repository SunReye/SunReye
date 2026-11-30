<!--
  One field of a type entered by hand (ADR 34, #969): a choice, or text or a number in its unit,
  marked where it is missing or not valid.
-->
<script lang="ts">
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import EditorChoice from "./EditorChoice.svelte";
  import type { FormField } from "./type-forms.ts";

  let {
    field,
    value,
    invalid,
    onchange,
  }: {
    field: FormField;
    value: string | undefined;
    invalid: boolean;
    onchange: (value: string) => void;
  } = $props();

  const label = $derived(
    field.kind === "number" && field.unit !== ""
      ? `${field.label()} (${field.unit})`
      : field.label(),
  );
</script>

{#if field.kind === "choice"}
  <EditorChoice
    title={label}
    choices={field.choices.map((choice) => ({ value: choice.value, label: choice.label() }))}
    current={value}
    onchoose={onchange}
  />
{:else}
  <label class="flex flex-col gap-1 px-1 text-xs font-medium text-muted-foreground">
    {label}
    <Input
      inputmode={field.kind === "number" ? "decimal" : "text"}
      aria-invalid={invalid}
      value={value ?? ""}
      oninput={(event) => {
        onchange(event.currentTarget.value);
      }}
    />
  </label>
{/if}
{#if invalid}
  <p class="px-1 text-xs text-destructive">{m.editor_type_missing()}</p>
{/if}
