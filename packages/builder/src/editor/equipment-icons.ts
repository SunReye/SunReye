// The inspector's row icons for the equipment objects (#977, #978), by kind.
import type { Component } from "svelte";
import type { EquipmentKind } from "@sunreye/scene";
import BatteryMedium from "@lucide/svelte/icons/battery-medium";
import EvCharger from "@lucide/svelte/icons/ev-charger";
import Gauge from "@lucide/svelte/icons/gauge";
import PlugZap from "@lucide/svelte/icons/plug-zap";

export const EQUIPMENT_ICONS: Readonly<Record<EquipmentKind, Component<{ class?: string }>>> = {
  inverter: PlugZap,
  battery: BatteryMedium,
  meter: Gauge,
  wallbox: EvCharger,
};
