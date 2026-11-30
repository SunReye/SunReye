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
  import type { DeviceKind, Held, Optimized } from "./optimizing.ts";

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
    readonly held: Held;
  }

  /** A kind's words: its title on a module's page and on a device's, and its removal. */
  interface Words {
    readonly property: Section["property"];
    readonly module: () => string;
    readonly device: () => string;
    readonly none: () => string;
    readonly detach: () => string;
  }

  const WORDS: Readonly<Record<DeviceKind, Words>> = {
    optimizer: {
      property: "optimizerType",
      module: m.editor_module_optimizer,
      device: m.editor_optimizer_type,
      none: m.editor_module_optimizer_none,
      detach: m.editor_optimizer_detach,
    },
    microInverter: {
      property: "microInverterType",
      module: m.editor_module_micro_inverter,
      device: m.editor_micro_inverter_type,
      none: m.editor_module_micro_inverter_none,
      detach: m.editor_micro_inverter_detach,
    },
  };

  const KINDS: readonly DeviceKind[] = ["optimizer", "microInverter"];

  const module = $derived(one.kind === "module");

  /** The kind of the device on it, where one is. */
  const on = $derived(KINDS.find((kind) => optimized?.[kind].device !== undefined));

  const sections = $derived.by((): Section[] => {
    if (optimized === undefined) return [];

    const sectionOf = (kind: DeviceKind): Section => ({
      property: WORDS[kind].property,
      title: module ? WORDS[kind].module() : WORDS[kind].device(),
      none: WORDS[kind].none(),
      held: optimized[kind],
    });

    if (!module) return [sectionOf(on ?? "optimizer")];

    // A module has one device: the kind it has, else each kind there is a type of.
    return KINDS.flatMap((kind) =>
      (on === undefined ? optimized[kind].types.length > 0 : kind === on) ? [sectionOf(kind)] : [],
    );
  });

  /** None takes the device off, a type changes it or attaches one. */
  function chosenFor({ property, held: { device } }: Section, chosen: string): Entry | undefined {
    if (chosen === NONE) return device === undefined ? undefined : { detach: device };

    if (chosen === "") return undefined;

    const type = Number(chosen);

    return device === undefined
      ? { attach: [one.id], type }
      : { ids: [device], property, value: type };
  }

  const detach = $derived(WORDS[on ?? "optimizer"].detach());
</script>

{#each sections as section (section.property)}
  <EditorChoice
    title={section.title}
    choices={[
      ...(module ? [{ value: NONE, label: section.none }] : []),
      ...section.held.types.map(({ id, name }) => ({ value: String(id), label: name })),
    ]}
    current={String(section.held.type ?? NONE)}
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
