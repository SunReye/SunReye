<!--
  The in-scene context menu (ADR 31, #923): beside the pointer, the verbs for the selection the
  filter offers and, on a sloped roof face, the ready dormers, on empty ground where the filter
  draws, the ready roofs (#928), where it picks obstacles, the obstacles (#950); one that cannot be
  done here says why instead of being chosen.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { EDIT_POINTS } from "./filter.ts";
  import { GROUND_MENU_WORDS } from "./ground-words.ts";
  import type { Choice, Equipping, Item, Menu } from "./menu.ts";
  import { READY_WORDS } from "./ready-words.ts";
  import { isDeviceAttach, type DeviceAttach } from "./device-actions.ts";
  import { isWireAuto, isWireInto, type WireAuto, type WireInto } from "./wire-actions.ts";
  import { worded } from "./words.ts";

  let {
    menu,
    toWire = 0,
    microInverters = false,
    onact,
  }: {
    menu: Menu;
    /** How many modules Wire has to wire: the menu says so over its items. */
    toWire?: number;
    /** What Wire has to wire are micro-inverters, wired into AC circuits (#972). */
    microInverters?: boolean;
    onact: (action: Action, chosen: "menu") => void;
  } = $props();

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
    "add.rackField": m.editor_menu_add_rack_field,
    "add.balcony": m.editor_menu_add_balcony,
    fillFace: m.editor_menu_fill_face,
    clearFace: m.editor_menu_clear_face,
    "optimizer.detach": m.editor_optimizer_detach,
    "microInverter.detach": m.editor_micro_inverter_detach,
    "wire.new": m.editor_wire_new,
    "wire.unwire": m.editor_wire_unwire,
    "wire.drop": m.editor_wire_drop,
    "wire.unwired": m.editor_wire_unwired_select,
    "wire.unwiredMicroInverters": m.editor_wire_unwired_micro_inverters_select,
    "add.equipment": m.editor_add_equipment,
    ...READY_WORDS,
    ...GROUND_MENU_WORDS,
  } satisfies Record<Exclude<Choice, WireInto | WireAuto | DeviceAttach | Equipping>, () => string>;

  const isLabelled = (action: Choice): action is keyof typeof LABELS => action in LABELS;

  /** An item in words: a string, a device type or a plant's device by its name. */
  function labelOf({ action, name = "" }: Item): string {
    if (isWireInto(action)) return m.editor_wire_into({ name });

    if (isDeviceAttach(action))
      return action.startsWith("microInverter.")
        ? m.editor_micro_inverter_attach({ name })
        : m.editor_optimizer_attach({ name });

    if (action === "wire.new" && microInverters) return m.editor_wire_new_circuit();

    if (isWireAuto(action)) return m.editor_wire_auto();

    // An equipment object is offered by its device's name.
    return isLabelled(action) ? LABELS[action]() : name;
  }
</script>

<div
  role="menu"
  tabindex="-1"
  aria-label={m.editor_menu()}
  class="canvas-chip absolute flex max-h-[calc(100%-6rem)] min-w-40 flex-col overflow-y-auto rounded-md p-1 text-sm ring-1 ring-border/60 elevation-1"
  style:left="min({menu.at[0]}px, calc(100% - 11rem))"
  style:top="min({menu.at[1]}px, calc(100% - 16rem))"
  oncontextmenu={(event) => {
    // Opened on the right button's press: where the browser's menu follows the release, it lands here.
    event.preventDefault();
  }}
>
  {#if toWire > 0}
    <p class="px-2.5 py-1.5 text-xs text-muted-foreground">
      {microInverters
        ? m.editor_wire_selected_micro_inverters({ count: toWire })
        : m.editor_wire_selected({ count: toWire })}
    </p>
  {/if}
  {#each menu.items as item (item.action)}
    {@const { action, why } = item}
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
        {labelOf(item)}
      </Button>
    {:else}
      <!-- Cannot be done here: it says why instead of being chosen. -->
      <div role="menuitem" aria-disabled="true" class="flex flex-col px-2.5 py-1.5">
        <span class="text-muted-foreground">{labelOf(item)}</span>
        <span class="text-xs text-muted-foreground">{worded(why)}</span>
      </div>
    {/if}
  {/each}
</div>
