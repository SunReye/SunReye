<!--
  What a roof face's new modules are laid by, in the inspector (ADR 31, ADR 35, #910): the
  orientation a face without a field takes, Fill face's gap, centring and keep-out margin, then Fill
  face and, while it holds modules, Clear face. They are the editor's, never stored; a typed
  centimetre value is sent on Enter or on leaving its field.
-->
<script lang="ts">
  import { tick } from "svelte";
  import { Button } from "@sunreye/ui/button";
  import { Input } from "@sunreye/ui/input";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import { shownNumber } from "./numbers.ts";

  let {
    laying,
    fill,
    onenter,
    onact,
  }: {
    laying: View["laying"];
    fill: NonNullable<View["fill"]>;
    onenter: (entry: Entry) => void;
    onact: (action: Action) => void;
  } = $props();

  const ORIENTATIONS = $derived([
    { value: "portrait", label: m.editor_orientation_portrait() },
    { value: "landscape", label: m.editor_orientation_landscape() },
  ]);

  const ALIGNMENTS = $derived([
    { value: "lowerLeft", label: m.editor_laying_lower_left() },
    { value: "centred", label: m.editor_laying_centred() },
  ]);

  const CENTIMETRES = 100;

  /** Centimetres shown for `metres`. */
  const shown = (metres: number): string => shownNumber(metres * CENTIMETRES, 0);

  /** Typed centimetres as metres, a decimal comma as a point; none where it is no number. */
  function metresOf(text: string): number | undefined {
    const value = Number(text.trim().replace(",", "."));

    return text.trim() === "" || !Number.isFinite(value) ? undefined : value / CENTIMETRES;
  }

  /** Sends the field's value, then shows the value in force: one not taken reads as before. */
  async function typed(
    event: Event & { currentTarget: HTMLInputElement },
    field: "gap" | "keepOut",
  ) {
    const input = event.currentTarget;
    const value = metresOf(input.value);

    if (value !== undefined)
      onenter({ laying: field === "gap" ? { gap: value } : { keepOut: value } });

    await tick();
    input.value = shown(laying[field]);
  }
</script>

{#snippet centimetres(label: string, field: "gap" | "keepOut")}
  <Item.Root size="sm" class="min-h-11 rounded-none border-0 px-4 py-1.5">
    <Item.Content>
      <Item.Title class="font-normal text-muted-foreground">{label}</Item.Title>
    </Item.Content>
    <Item.Actions class="gap-1">
      <Input
        aria-label={label}
        class="h-8 w-24 text-right tabular-nums"
        inputmode="decimal"
        value={shown(laying[field])}
        onchange={(event) => {
          void typed(event, field);
        }}
      />
      <span class="w-5 text-muted-foreground">cm</span>
    </Item.Actions>
  </Item.Root>
{/snippet}

{#snippet button(label: string, action: Action)}
  <Button
    variant="outline"
    size="sm"
    class="justify-start"
    onclick={() => {
      onact(action);
    }}
  >
    {label}
  </Button>
{/snippet}

{#if !fill.clear}
  <EditorChoice
    title={m.editor_orientation_new()}
    choices={ORIENTATIONS}
    current={laying.orientation}
    onchoose={(chosen) => {
      if (chosen === "portrait" || chosen === "landscape")
        onenter({ laying: { orientation: chosen } });
    }}
  />
{/if}
<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_menu_fill_face()}</h3>
  <Item.Group class="gap-0 divide-y divide-border/60 rounded-lg ring-1 ring-border/60">
    {@render centimetres(m.editor_laying_gap(), "gap")}
    {@render centimetres(m.editor_laying_keep_out(), "keepOut")}
  </Item.Group>
</div>
<EditorChoice
  title={m.editor_laying_alignment()}
  choices={ALIGNMENTS}
  current={laying.alignment}
  onchoose={(chosen) => {
    if (chosen === "lowerLeft" || chosen === "centred") onenter({ laying: { alignment: chosen } });
  }}
/>
{@render button(m.editor_menu_fill_face(), "fillFace")}
{#if fill.clear}
  {@render button(m.editor_menu_clear_face(), "clearFace")}
{/if}
