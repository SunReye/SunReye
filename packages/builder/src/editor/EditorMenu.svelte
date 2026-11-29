<!--
  The in-scene context menu (ADR 31, #923): beside the pointer, the verbs for the selection the
  filter offers and, on a sloped roof face, the ready dormers, on empty ground where the filter
  draws, the ready roofs (#928), where it picks obstacles, the obstacles (#950); one that cannot be done here says why instead of being chosen.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { EDIT_POINTS } from "./filter.ts";
  import { GROUND_MENU_WORDS } from "./ground-words.ts";
  import type { Choice, Menu } from "./menu.ts";
  import { READY_WORDS } from "./ready-words.ts";
  import { worded } from "./words.ts";

  let { menu, onact }: { menu: Menu; onact: (action: Action, chosen: "menu") => void } = $props();

  const LABELS = {
    move: m.editor_menu_move,
    rotate: m.editor_menu_rotate,
    resize: m.editor_menu_resize,
    [EDIT_POINTS]: m.editor_menu_edit_shape,
    duplicate: m.editor_menu_duplicate,
    delete: m.editor_menu_delete,
    properties: m.editor_menu_properties,
    alignView: m.editor_menu_align_view,
    insertPoint: m.editor_menu_insert_point,
    step: m.editor_menu_step,
    makeRoof: m.editor_menu_make_roof,
    "add.window": m.editor_menu_add_window,
    "add.frenchWindow": m.editor_menu_add_french_window,
    "add.frontDoor": m.editor_menu_add_front_door,
    "add.garageDoor": m.editor_menu_add_garage_door,
    "add.roofChimney": m.editor_menu_add_roof_chimney,
    "add.roofWindow": m.editor_menu_add_roof_window,
    "add.balcony": m.editor_menu_add_balcony,
    fillFace: m.editor_menu_fill_face,
    clearFace: m.editor_menu_clear_face,
    ...READY_WORDS,
    ...GROUND_MENU_WORDS,
  } satisfies Record<Choice, () => string>;
</script>

<div
  role="menu"
  aria-label={m.editor_menu()}
  class="canvas-chip absolute flex max-h-[calc(100%-6rem)] min-w-40 flex-col overflow-y-auto rounded-md p-1 text-sm ring-1 ring-border/60 elevation-1"
  style:left="min({menu.at[0]}px, calc(100% - 11rem))"
  style:top="min({menu.at[1]}px, calc(100% - 16rem))"
>
  {#each menu.items as { action, why } (action)}
    {#if why === undefined}
      <Button
        variant="ghost"
        size="sm"
        role="menuitem"
        class="justify-start"
        onclick={() => {
          onact(action, "menu");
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
