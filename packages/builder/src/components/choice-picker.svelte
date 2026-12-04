<script lang="ts" generics="Value">
  import { untrack, type Snippet } from "svelte";
  import type { Outcome } from "./value-editor/editable.ts";
  import ValueEditor from "./value-editor/value-editor.svelte";

  type Choice = { readonly value: Value; readonly label: string; readonly group?: string };

  let {
    label,
    options,
    value,
    open = $bindable(false),
    onchoose,
    item,
    note,
    id,
    layout,
  }: {
    label: string;
    options: readonly Choice[];
    value?: Value | undefined;
    open?: boolean;
    onchoose: (value: Value) => void;
    item?: Snippet<[Choice]> | undefined;
    note?: string | undefined;
    id?: string | undefined;
    layout?: Snippet<[Snippet]> | undefined;
  } = $props();

  let shown = $state.raw<readonly Choice[]>([]);

  // The wheel and its Apply action both read the options in force when it opened.
  $effect.pre(() => {
    if (open) shown = untrack(() => options);
  });

  const edit = $derived({
    kind: "enum",
    name: label,
    options: shown.map(({ label: text, group }, index) => ({
      value: index,
      text: group && !text.includes(group) ? `${group} · ${text}` : text,
    })),
  } as const);

  const selected = $derived(shown.findIndex((option) => option.value === value));

  function apply(index: number): Promise<Outcome> {
    const picked = shown[index];

    if (picked !== undefined) onchoose(picked.value);

    return Promise.resolve({ kind: "confirmed" });
  }
</script>

{#snippet row(index: number)}
  {@const option = shown[index]}
  {#if option}
    {@render item?.(option)}
  {/if}
{/snippet}

<ValueEditor
  key={label}
  {edit}
  current={selected < 0 ? null : selected}
  bind:open
  onapply={apply}
  item={item ? row : undefined}
  {note}
  {id}
  {layout}
/>
