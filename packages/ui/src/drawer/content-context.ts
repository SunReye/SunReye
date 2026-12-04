import { hasContext, setContext } from "svelte";

const KEY = Symbol("Drawer.Content");

export function markDrawerContent(): void {
  setContext(KEY, true);
}

export function inDrawerContent(): boolean {
  return hasContext(KEY);
}
