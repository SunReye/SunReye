<!--
  The selection's exact numbers in the inspector (ADR 35 *Inspector*, #928): a part's eave height
  and a roof face's pitch take a typed value, Enter or leaving the field sends it as one undo
  step; the other numbers are shown.
-->
<script lang="ts">
  import { Input } from "@sunreye/ui/input";
  import { m } from "../paraglide/messages.js";
  import type { Entry, View } from "./editor.ts";

  let { inspected, onenter }: { inspected: View["inspected"]; onenter: (entry: Entry) => void } =
    $props();

  /** What the inspector calls an element of `kind`. */
  function named(kind: string): string {
    if (kind === "building") return m.editor_kind_building();

    if (kind === "part") return m.editor_kind_part();

    return kind === "face" ? m.editor_kind_face() : m.editor_kind_other();
  }

  /** A number as the inspector shows it: a decimal comma where the language has one. */
  const shown = (value: number, digits: number): string => value.toFixed(digits);

  /** A typed number: a decimal comma as a point; none where it is no number. */
  function numberOf(text: string): number | undefined {
    const value = Number(text.trim().replace(",", "."));

    return text.trim() === "" || !Number.isFinite(value) ? undefined : value;
  }

  /** Sends the field's value where it differs from the one shown, then shows the value in force. */
  function sent(
    event: Event & { currentTarget: HTMLInputElement },
    id: number,
    field: "eaveHeight" | "pitch",
    was: number,
  ) {
    const value = numberOf(event.currentTarget.value);

    if (value !== undefined && value !== was) onenter({ id, field, value });

    // The value in force: a taken one comes back as the engine read it, a refused one leaves it.
    event.currentTarget.value = shown(was, field === "pitch" ? 1 : 2);
  }
</script>

{#snippet number(label: string, value: string, unit: string)}
  <div class="flex items-center justify-between gap-2 text-sm">
    <span class="text-muted-foreground">{label}</span>
    <span class="tabular-nums">{value} {unit}</span>
  </div>
{/snippet}

{#snippet typed(
  id: number,
  field: "eaveHeight" | "pitch",
  value: number,
  label: string,
  unit: string,
)}
  <label class="flex items-center justify-between gap-2 text-sm">
    <span class="text-muted-foreground">{label}</span>
    <span class="flex items-center gap-1">
      <Input
        class="h-8 w-24 text-right tabular-nums"
        inputmode="decimal"
        value={shown(value, field === "pitch" ? 1 : 2)}
        onchange={(event) => {
          sent(event, id, field, value);
        }}
      />
      <span class="w-4 text-muted-foreground">{unit}</span>
    </span>
  </label>
{/snippet}

{#each inspected as { id, kind, values } (id)}
  <section class="flex flex-col gap-2" aria-label={named(kind)}>
    <h3 class="text-sm font-medium">{named(kind)}</h3>
    {#if values?.kind === "part"}
      {@render typed(id, "eaveHeight", values.eaveHeight, m.editor_eave_height(), "m")}
      {@render number(m.editor_ridge_height(), shown(values.ridgeHeight, 2), "m")}
    {:else if values?.kind === "face"}
      {@render typed(id, "pitch", values.pitch, m.editor_pitch(), "°")}
      {@render number(m.editor_area(), shown(values.area, 1), "m²")}
      {@render number(m.editor_module_area(), shown(values.moduleArea, 1), "m²")}
    {/if}
  </section>
{/each}
