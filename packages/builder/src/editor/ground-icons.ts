// The row icons of what lies on the ground beside obstacles (#951): a ground surface, a fence and a
// car place.
import type { Component } from "svelte";
import CarFront from "@lucide/svelte/icons/car-front";
import Fence from "@lucide/svelte/icons/fence";
import LandPlot from "@lucide/svelte/icons/land-plot";

export const GROUND_ICONS: Readonly<
  Record<"groundSurface" | "fence" | "carPlace", Component<{ class?: string }>>
> = {
  groundSurface: LandPlot,
  fence: Fence,
  carPlace: CarFront,
};
