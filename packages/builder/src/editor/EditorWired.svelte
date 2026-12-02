<!--
  Wire's action bar after a drag (ADR 31 *Wire: a drag makes a string*, #1023): it names the
  string the drag made or extended, its module count and cold open-circuit voltage, offers
  another input of its inverter, or of the first that lists inputs where it is on none, undo, and
  the modules still in no string. For an AC circuit: its name and micro-inverter count.
-->
<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import { Button } from "@sunreye/ui/button";
  import * as DropdownMenu from "@sunreye/ui/dropdown-menu";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import { shownNumber } from "./numbers.ts";
  import { wireInput } from "./wire-actions.ts";

  let { view, onact }: { view: View; onact: (action: Action) => void } = $props();

  const string = $derived(view.wiring?.strings.find(({ id }) => id === view.made));
  const circuit = $derived(view.wiring?.circuits.find(({ id }) => id === view.made));

  /** The inverter whose inputs are offered: the string's, else the first that lists inputs. */
  const device = $derived(
    view.wiring?.devices.find(({ id }) => id === string?.values.device) ??
      view.wiring?.devices.find(({ inputs }) => inputs > 0),
  );

  const said = $derived.by(() => {
    if (string !== undefined) {
      const { name, modules, coldVoltage } = string.values;

      return [
        name,
        m.editor_string_modules({ count: modules.length }),
        ...(coldVoltage === undefined
          ? []
          : [m.editor_wire_volts({ volts: shownNumber(coldVoltage, 0) })]),
      ].join(" · ");
    }

    if (circuit === undefined) return;

    const { name, microInverters } = circuit.values;

    return `${name} · ${m.editor_wire_micro_inverters({ count: microInverters.length })}`;
  });

  const input = $derived(
    string?.values.input === undefined
      ? m.editor_wire_no_input()
      : m.editor_wire_input({ input: string.values.input }),
  );

  const unwired = $derived(view.wiring?.unwired.length ?? 0);
</script>

{#if said !== undefined && (view.toWire?.length ?? 0) === 0}
  <div
    role="toolbar"
    aria-label={m.editor_wire()}
    class="canvas-chip no-scrollbar flex h-11 max-w-full items-center gap-1 overflow-x-auto rounded-md px-2 text-sm whitespace-nowrap ring-1 ring-border/60 elevation-1"
  >
    <span role="status" class="flex shrink-0 items-center gap-2 px-1 tabular-nums">
      <span
        class="size-3 shrink-0 rounded-full"
        style:background={string?.colour ?? circuit?.colour}
      ></span>
      {said}
    </span>
    {#if string !== undefined && device !== undefined}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}
            <Button {...props} variant="ghost" size="sm" class="shrink-0 gap-1">
              {input}
              <ChevronDown class="size-4" />
            </Button>
          {/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start" class="w-44">
          {#each { length: device.inputs }, at (at)}
            <DropdownMenu.Item
              class="min-h-10"
              onSelect={() => {
                onact(wireInput(device.id, at + 1));
              }}
            >
              {m.editor_wire_input({ input: at + 1 })}
            </DropdownMenu.Item>
          {/each}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    {/if}
    <Button
      variant="ghost"
      size="icon-sm"
      class="shrink-0"
      aria-label={m.builder_undo()}
      title={m.builder_undo()}
      onclick={() => {
        onact("undo");
      }}
    >
      <Undo2 />
    </Button>
    {#if string !== undefined && unwired > 0}
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0"
        onclick={() => {
          onact("wire.unwired");
        }}
      >
        {m.editor_wire_unwired({ count: unwired })}
      </Button>
    {/if}
  </div>
{/if}
