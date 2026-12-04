<!-- The value editor uses the same content in a touch drawer or a desktop dialog (ADR 21). -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import ResponsiveSheet from "../responsive-sheet.svelte";
  import type { Editable, Outcome, Refusal } from "./editable.ts";
  import EditorBody from "./editor-body.svelte";

  let {
    key,
    edit,
    current,
    open = $bindable(false),
    onapply,
    refusal,
    item,
    note,
    id,
    layout,
  }: {
    key: string;
    edit: Editable;
    current: number | null;
    open?: boolean;
    onapply: (value: number) => Promise<Outcome>;
    refusal?: Refusal | undefined;
    item?: Snippet<[number]> | undefined;
    note?: string | undefined;
    id?: string | undefined;
    layout?: Snippet<[Snippet]> | undefined;
    /** Compatibility with rows that supplied an anchor before the editor became a dialog. */
    anchor?: HTMLElement | null;
    below?: boolean;
  } = $props();

  async function apply(value: number): Promise<Outcome> {
    const outcome = await onapply(value);

    if (outcome.kind === "confirmed") open = false;

    return outcome;
  }
</script>

<ResponsiveSheet bind:open label={edit.name} {id} titled picker>
  <div
    class="min-h-0 touch-pan-y overflow-y-auto overscroll-contain px-5 pt-2 pb-2"
    data-vaul-no-drag
  >
    {#snippet body()}
      {#key key}
        <EditorBody {edit} {current} onapply={apply} {refusal} {item} {note} />
      {/key}
    {/snippet}
    {#if layout}
      {@render layout(body)}
    {:else}
      {@render body()}
    {/if}
  </div>
</ResponsiveSheet>
