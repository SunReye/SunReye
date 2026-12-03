// Which key starts typing into the value box (ADR 31, amended 2026-12-02, #1034): a digit, a
// decimal mark or a minus, typed with no modifier while no field has focus.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a DOM event and its target are never deeply readonly. */

/** Whether `target` takes typed text itself. */
const typedInto = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLElement && target.isContentEditable);

const modified = ({ ctrlKey, metaKey, altKey }: KeyboardEvent): boolean =>
  ctrlKey || metaKey || altKey;

/** Whether `event` starts a number in the value box. */
export const startsValue = (event: KeyboardEvent): boolean =>
  /^[\d,.-]$/u.test(event.key) && !modified(event) && !typedInto(event.target);
