// Where the menu the inspector's "⋯" opens stands (ADR 31 *The menu*, #1025): in the canvases'
// frame, which is the editor's first child, at the button's foot and kept inside the frame's width.

/** The point of the frame under `button`; none where the editor has no frame. */
export function anchorOf(button: Element): [number, number] | undefined {
  const frame = button.closest("[data-editor-root]")?.firstElementChild?.getBoundingClientRect();
  const at = button.getBoundingClientRect();

  return frame && [Math.min(at.left - frame.left, frame.width - 4), at.bottom - frame.top];
}
