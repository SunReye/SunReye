<!-- A form select that opens the shared value picker. -->
<script lang="ts" generics="Value extends string">
  import type { Snippet } from "svelte";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { ChoicePicker } from "@sunreye/builder/controls";
  import { Button } from "@sunreye/ui/button";
  import FormField from "./form-field.svelte";
  import type { Choice } from "./select/choices.ts";

  let {
    value = $bindable(),
    options,
    label,
    field = false,
    id,
    size = "default",
    disabled = false,
    note,
    item,
    class: className,
    onchange,
  }: {
    value: Value;
    /** In order; a run of options with one `group` stands under that heading. */
    options: readonly Choice<Value>[];
    /** The control's accessible name, where no visible label points at its `id`. */
    label?: string;
    /** Shows `label` above the control, which then fills the field's width. */
    field?: boolean;
    id?: string;
    size?: "sm" | "default";
    disabled?: boolean;
    /** A line at the list's foot, said once for every option. */
    note?: string | undefined;
    /** An option's row in the list, where its label alone does not say it. */
    item?: Snippet<[Choice<Value>]>;
    class?: string;
    onchange?: (value: Value) => void;
  } = $props();

  let open = $state(false);
  const popup = $props.id();

  const shown = $derived(options.find((option) => option.value === value)?.label ?? value);

  function choose(next: Value): void {
    if (next === value) return;

    value = next;
    onchange?.(next);
  }
</script>

{#snippet select(at: string | undefined)}
  <Button
    {...at === undefined ? {} : { id: at }}
    aria-label={field ? undefined : label}
    role="combobox"
    aria-controls={open ? popup : undefined}
    aria-haspopup="dialog"
    aria-expanded={open}
    variant="outline"
    {size}
    disabled={disabled || options.length === 0}
    class={["min-w-0 justify-between gap-2", field && "w-full", className]}
    onclick={() => (open = true)}
  >
    <span class="truncate">{shown}</span>
    <ChevronDown class="shrink-0 text-muted-foreground" />
  </Button>
{/snippet}

{#if field}
  <FormField label={label ?? ""}>
    {#snippet children({ id: at })}
      {@render select(at)}
    {/snippet}
  </FormField>
{:else}
  {@render select(id)}
{/if}

<ChoicePicker
  bind:open
  label={label ?? shown}
  {value}
  {options}
  {note}
  {item}
  id={popup}
  onchoose={choose}
/>
