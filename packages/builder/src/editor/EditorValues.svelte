<!--
  The value box (ADR 31, #924): beside the pointer, the drag's live values, each a field that takes
  a typed value on Enter. Tab moves between the fields. Esc in a field backs out as it does on
  the canvas.
-->
<script lang="ts">
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import type { Field, Values } from "./tool.ts";

  let {
    values,
    ontype,
    onescape,
  }: {
    values: Values;
    /** A value typed into field `at`. */
    ontype: (at: number, value: number) => void;
    onescape: () => void;
  } = $props();

  const FIELDS = {
    distance: { label: m.editor_field_distance, unit: "m", digits: 2 },
    direction: { label: m.editor_field_direction, unit: "°", digits: 1 },
    angle: { label: m.editor_field_angle, unit: "°", digits: 1 },
  } satisfies Record<Field["name"], { label: () => string; unit: string; digits: number }>;

  /** A typed number: a decimal comma as a point. */
  const numberOf = (text: string): number => Number(text.trim().replace(",", "."));

  function typed(at: number, { currentTarget }: Event & { currentTarget: HTMLInputElement }) {
    const value = numberOf(currentTarget.value);

    if (currentTarget.value.trim() !== "" && Number.isFinite(value)) ontype(at, value);
  }

  function key(event: KeyboardEvent) {
    if (event.key !== "Escape") return;

    event.preventDefault();
    onescape();
  }
</script>

<div
  role="group"
  aria-label={m.editor_value_box()}
  class="canvas-chip absolute flex gap-2 rounded-md p-1.5 text-sm ring-1 ring-border/60 elevation-1"
  style:left="{values.at[0] + 16}px"
  style:top="{values.at[1] + 16}px"
>
  {#each values.fields as { name, value }, at (name)}
    {@const { label, unit, digits } = FIELDS[name]}
    <label class="flex items-center gap-1">
      <span class="text-muted-foreground">{label()}</span>
      <Input
        class="h-7 w-20 tabular-nums"
        inputmode="decimal"
        value={value.toFixed(digits)}
        onchange={(event) => {
          typed(at, event);
        }}
        onkeydown={key}
      />
      <span class="text-muted-foreground">{unit}</span>
    </label>
  {/each}
</div>
