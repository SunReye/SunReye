/** Keeps browser editing and link actions available inside an editor surface. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- cancels the DOM event in place.
export function preventNativeMenu(event: MouseEvent): void {
  const target = event.target;

  if (target instanceof HTMLElement && target.isContentEditable) return;

  if (target instanceof Element && target.closest("input, textarea, a[href]")) return;

  event.preventDefault();
}
