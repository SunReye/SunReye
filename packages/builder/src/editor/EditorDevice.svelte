<!--
  A module's or a device's optimizer and micro-inverter in the inspector (ADR 34, #969, #971): a
  module's page attaches one of a type serving one, changes its type or takes it off, and offers
  the one kind its other device leaves open; a device's page changes its type to another serving
  as many modules, or takes it off its modules. Each is one undo step.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import type { Optimized, TypeRow } from "./optimizing.ts";

  let {
    one,
    optimized,
    onenter,
    onact,
  }: {
    /** The module, optimizer or micro-inverter selected. */
    one: { readonly id: number; readonly kind: string };
    optimized: Optimized | undefined;
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();

  const NONE = "none";

  /** One kind of device on the page: what it is called and may take, and what is on the module. */
  interface Section {
    readonly property: "optimizerType" | "microInverterType";
    readonly title: string;
    readonly none: string;
    readonly types: readonly TypeRow[];
    readonly device: Id | undefined;
    readonly type: Id | undefined;
  }

  const module = $derived(one.kind === "module");

  const sections = $derived.by((): Section[] => {
    if (optimized === undefined) return [];

    const { optimizer, micro } = optimized;

    const optimizers: Section = {
      property: "optimizerType",
      title: module ? m.editor_module_optimizer() : m.editor_optimizer_type(),
      none: m.editor_module_optimizer_none(),
      types: optimized.types,
      device: optimizer,
      type: optimized.type,
    };

    const micros: Section = {
      property: "microInverterType",
      title: module ? m.editor_module_micro_inverter() : m.editor_micro_inverter_type(),
      none: m.editor_module_micro_inverter_none(),
      types: optimized.microTypes,
      device: micro,
      type: optimized.microType,
    };

    if (!module) return [micro === undefined ? optimizers : micros];

    // A module has one device: the kind it has, else each kind there is a type of.
    return [optimizers, micros].filter(
      (section) =>
        section.device !== undefined ||
        (section.types.length > 0 && optimizer === undefined && micro === undefined),
    );
  });

  /** None takes the device off, a type changes it or attaches one. */
  function chosenFor(section: Section, chosen: string): Entry | undefined {
    if (chosen === NONE)
      return section.device === undefined ? undefined : { detach: section.device };

    if (chosen === "") return undefined;

    const type = Number(chosen);

    if (section.device === undefined) return { attach: [one.id], type };

    return section.property === "optimizerType"
      ? { ids: [section.device], property: "optimizerType", value: type }
      : { ids: [section.device], property: "microInverterType", value: type };
  }

  const detach = $derived(
    optimized?.micro === undefined ? m.editor_optimizer_detach() : m.editor_micro_inverter_detach(),
  );
</script>

{#each sections as section (section.property)}
  <EditorChoice
    title={section.title}
    choices={[
      ...(module ? [{ value: NONE, label: section.none }] : []),
      ...section.types.map(({ id, name }) => ({ value: String(id), label: name })),
    ]}
    current={String(section.type ?? NONE)}
    onchoose={(chosen) => {
      const entry = chosenFor(section, chosen);

      if (entry !== undefined) onenter(entry);
    }}
  />
{/each}
{#if !module && optimized !== undefined}
  <Button
    variant="outline"
    size="sm"
    class="justify-start"
    onclick={() => {
      onact("delete");
    }}
  >
    {detach}
  </Button>
{/if}
