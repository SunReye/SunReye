<!--
  The value box (ADR 31, #924): beside the pointer, the drag's live values, each a field that takes
  typed values: Enter in any field sends every field's value at once, so a pair half typed is never
  applied. Tab moves between the fields. Esc in a field backs out as it does on the canvas. A digit
  typed while no field has focus starts the first field, so a drawing tool's pointer need not cross
  the canvas to reach the box. From the first key typed until Enter or focus leaving the box, it
  holds its values where it stands: a pointer moving on never writes over what is being typed.
-->
<script lang="ts">
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import { shownNumber } from "./numbers.ts";
  import type { Field, FieldName, Values } from "./mode.ts";
  import { startsValue } from "./value-keys.ts";

  let {
    values,
    ontype,
    onescape,
  }: {
    values: Values;
    /** Values typed, one for each field. */
    ontype: (values: readonly number[]) => void;
    onescape: () => void;
  } = $props();

  const FIELDS = {
    distance: { label: m.editor_field_distance, unit: "m", digits: 2 },
    direction: { label: m.editor_field_direction, unit: "°", digits: 1 },
    angle: { label: m.editor_field_angle, unit: "°", digits: 1 },
    length: { label: m.editor_field_length, unit: "m", digits: 2 },
    width: { label: m.editor_field_width, unit: "m", digits: 2 },
    pitch: { label: m.editor_field_pitch, unit: "°", digits: 1 },
    height: { label: m.editor_field_height, unit: "m", digits: 2 },
    tall: { label: m.editor_field_tall, unit: "m", digits: 2 },
    depth: { label: m.editor_field_depth, unit: "m", digits: 2 },
    rise: { label: m.editor_field_rise, unit: "m", digits: 2 },
    railing: { label: m.editor_field_railing, unit: "m", digits: 2 },
    radius: { label: m.editor_field_radius, unit: "m", digits: 2 },
  } satisfies Record<FieldName, { label: () => string; unit: string; digits: number }>;

  /** The values as typing began; none while nothing is being typed. */
  let held: Values | undefined = $state.raw();

  /** The key typed outside any field that started the first one: its text until the hold ends. */
  let begun: string | undefined = $state();

  /** Typing ends: the values go live again. */
  function release() {
    held = undefined;
    begun = undefined;
  }

  /** What names a box: where it stands and its fields' names. */
  const named = ({ at, fields }: Values): string =>
    [...at, ...fields.map(({ name }) => name)].join();

  /** The fields shown: those held while the box is still the one typing began in, else the live
   * ones. */
  const fields: readonly Field[] = $derived(
    held !== undefined && named(held) === named(values) ? held.fields : values.fields,
  );

  let box: HTMLElement | undefined = $state();

  /** A digit typed outside any field starts the first one with it. */
  function started(event: KeyboardEvent) {
    const first = box?.querySelector("input");

    if (!startsValue(event) || !first) return;

    event.preventDefault();
    held = values;
    begun = event.key;
    first.focus();
  }

  /** Focus leaving the box lets its values go live again. */
  function left(event: FocusEvent & { currentTarget: HTMLElement }) {
    const to = event.relatedTarget;

    if (!(to instanceof Node && event.currentTarget.contains(to))) release();
  }

  /** A typed number: a decimal comma as a point. */
  const numberOf = (text: string): number => Number(text.trim().replace(",", "."));

  /** Every field's typed number in the box `input` is in; none while one is empty or no number. */
  function typed(input: HTMLInputElement): readonly number[] | undefined {
    const texts = [...(input.closest("[role=group]")?.querySelectorAll("input") ?? [])].map(
      (field) => field.value.trim(),
    );

    const numbers = texts.map((text) => numberOf(text));

    return texts.includes("") || numbers.some((value) => !Number.isFinite(value))
      ? undefined
      : numbers;
  }

  function key(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (event.key === "Escape") {
      event.preventDefault();
      onescape();
    } else if (event.key === "Enter") {
      event.preventDefault();

      const numbers = typed(event.currentTarget);

      if (numbers === undefined) return;

      release();
      ontype(numbers);
    }
  }
</script>

<svelte:window onkeydown={started} />

<div
  role="group"
  aria-label={m.editor_value_box()}
  class="canvas-chip absolute flex max-w-[calc(100%-1rem)] flex-wrap gap-2 rounded-md p-1.5 text-sm ring-1 ring-border/60 elevation-1"
  style:left="min({values.at[0] + 16}px, calc(100% - 12rem))"
  style:top="{values.at[1] + 16}px"
  bind:this={box}
  oninput={() => {
    held ??= values;
  }}
  onfocusout={left}
>
  {#each fields as { name, value }, at (name)}
    {@const { label, unit, digits } = FIELDS[name]}
    <label class="flex items-center gap-1">
      <span class="text-muted-foreground">{label()}</span>
      <Input
        class="h-7 w-20 tabular-nums"
        inputmode="decimal"
        value={at === 0 && begun !== undefined ? begun : shownNumber(value, digits)}
        onkeydown={key}
      />
      <span class="text-muted-foreground">{unit}</span>
    </label>
  {/each}
</div>
