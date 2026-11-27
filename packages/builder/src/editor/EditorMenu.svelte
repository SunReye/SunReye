<!--
  The in-scene context menu (ADR 31, #923): beside the pointer, the verbs for the selection the
  filter offers and, on a sloped roof face, the ready dormers (#928); one that cannot be done here
  says why instead of being chosen.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { OUTLINING } from "./filter.ts";
  import type { Choice, Menu } from "./menu.ts";
  import { worded } from "./words.ts";

  let { menu, onact }: { menu: Menu; onact: (action: Action) => void } = $props();

  const LABELS = {
    move: m.editor_menu_move,
    rotate: m.editor_menu_rotate,
    resize: m.editor_menu_resize,
    [OUTLINING]: m.editor_menu_edit_shape,
    duplicate: m.editor_menu_duplicate,
    delete: m.editor_menu_delete,
    properties: m.editor_menu_properties,
    alignView: m.editor_menu_align_view,
    insertPoint: m.editor_menu_insert_point,
    "dormer.schleppgaube": m.editor_menu_dormer_schleppgaube,
    "dormer.satteldachgaube": m.editor_menu_dormer_satteldachgaube,
    "dormer.walmgaube": m.editor_menu_dormer_walmgaube,
    "dormer.flachdachgaube": m.editor_menu_dormer_flachdachgaube,
    "dormer.zwerchhaus": m.editor_menu_dormer_zwerchhaus,
  } satisfies Record<Choice, () => string>;
</script>

<div
  role="menu"
  aria-label={m.editor_menu()}
  class="canvas-chip absolute flex min-w-40 flex-col rounded-md p-1 text-sm ring-1 ring-border/60 elevation-1"
  style:left="{menu.at[0]}px"
  style:top="{menu.at[1]}px"
>
  {#each menu.items as { action, why } (action)}
    {#if why === undefined}
      <Button
        variant="ghost"
        size="sm"
        role="menuitem"
        class="justify-start"
        onclick={() => {
          onact(action);
        }}
      >
        {LABELS[action]()}
      </Button>
    {:else}
      <!-- Cannot be done here: it says why instead of being chosen. -->
      <div role="menuitem" aria-disabled="true" class="flex flex-col px-2.5 py-1.5">
        <span class="text-muted-foreground">{LABELS[action]()}</span>
        <span class="text-xs text-muted-foreground">{worded(why)}</span>
      </div>
    {/if}
  {/each}
</div>
