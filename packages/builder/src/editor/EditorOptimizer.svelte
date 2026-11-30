<!--
  A module's or an optimizer's optimizer in the inspector (ADR 34, #969): a module's page attaches
  one of a type serving one, changes its type or takes it off; an optimizer's page changes its
  type to another serving as many modules, or takes it off its modules. Each is one undo step.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import type { Optimized } from "./optimizing.ts";

  let {
    one,
    optimized,
    onenter,
    onact,
  }: {
    /** The module or the optimizer selected. */
    one: { readonly id: number; readonly kind: string };
    optimized: Optimized | undefined;
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();

  const NONE = "none";

  const module = $derived(one.kind === "module");

  const choices = $derived([
    ...(module ? [{ value: NONE, label: m.editor_module_optimizer_none() }] : []),
    ...(optimized?.types ?? []).map(({ id, name }) => ({ value: String(id), label: name })),
  ]);

  /** None takes the optimizer off, a type changes it or attaches one. */
  function chosenFor(chosen: string): Entry | undefined {
    const optimizer = optimized?.optimizer;

    if (chosen === NONE) return optimizer === undefined ? undefined : { detach: optimizer };

    if (chosen === "") return undefined;

    const type = Number(chosen);

    return optimizer === undefined
      ? { attach: [one.id], type }
      : { ids: [optimizer], property: "optimizerType", value: type };
  }
</script>

{#if optimized !== undefined}
  <EditorChoice
    title={module ? m.editor_module_optimizer() : m.editor_optimizer_type()}
    {choices}
    current={String(optimized.type ?? NONE)}
    onchoose={(chosen) => {
      const entry = chosenFor(chosen);

      if (entry !== undefined) onenter(entry);
    }}
  />
{/if}
{#if !module}
  <Button
    variant="outline"
    size="sm"
    class="justify-start"
    onclick={() => {
      onact("delete");
    }}
  >
    {m.editor_optimizer_detach()}
  </Button>
{/if}
