<!--
  Wire's chip (ADR 31 *The chip*, #1024): while a drag draws a string, at the pointer, how many
  modules and their cold open-circuit voltage against the inverter's maximum; for a circuit, how
  many micro-inverters against the most one takes; red where some are past the limit. Without an
  inverter's limits it counts only. Above a finger, so the finger does not cover it. None while
  no drag draws.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Chip } from "./mode.ts";
  import { shownNumber } from "./numbers.ts";

  let { chip }: { chip: Chip | undefined } = $props();

  /** What the chip says, of `chip`. */
  function saidOf({ count, coldVoltage, maxVoltage, most }: Chip): string {
    if (most !== undefined) return m.editor_wire_chip_circuit({ count, most });

    const modules = m.editor_string_modules({ count });

    if (coldVoltage === undefined || maxVoltage === undefined) return modules;

    const volts = shownNumber(coldVoltage, 0);

    return `${modules} · ${m.editor_wire_chip_volts({ volts, max: shownNumber(maxVoltage, 0) })}`;
  }
</script>

{#if chip !== undefined}
  <div
    role="status"
    aria-label={m.editor_wire_chip()}
    class={[
      "canvas-chip pointer-events-none absolute z-20 rounded-md px-2 py-1 text-sm whitespace-nowrap tabular-nums ring-1 elevation-1",
      chip.past ? "text-destructive ring-destructive" : "ring-border/60",
      chip.touch
        ? "-translate-x-1/2 -translate-y-[calc(100%+3.5rem)]"
        : "translate-x-4 translate-y-4",
    ]}
    style:left="{chip.at[0]}px"
    style:top="{chip.at[1]}px"
  >
    {saidOf(chip)}
  </div>
{/if}
