import { page, userEvent } from "vitest/browser";
import { closed } from "../motion/animations.harness.ts";
import { settle } from "../motion/clock.harness.ts";

/** Move the wheel to a label and apply it through the picker. */
export async function applyChoice(field: string, value: string): Promise<void> {
  const dialog = page.getByRole("dialog", { name: field, exact: true });
  const wheel = dialog.getByRole("spinbutton", { name: field, exact: true });

  await wheel.click();

  const control = wheel.element();
  const first = Number(control.getAttribute("aria-valuemin"));
  const last = Number(control.getAttribute("aria-valuemax"));

  const matches = () => {
    const text = control.getAttribute("aria-valuetext");

    return text === value || text?.endsWith(` · ${value}`) === true;
  };

  if (!matches()) {
    await userEvent.keyboard("{Home}");
    await settle(() => Number(control.getAttribute("aria-valuenow")) === first);
  }

  for (let at = first + 1; !matches() && at <= last; at++) {
    // oxlint-disable-next-line no-await-in-loop -- the wheel takes one step at a time.
    await userEvent.keyboard("{ArrowUp}");
    // oxlint-disable-next-line no-await-in-loop -- wait for this step before starting the next.
    await settle(() => Number(control.getAttribute("aria-valuenow")) === at);
  }

  if (!matches()) throw new Error(`${value} is not in the ${field} picker`);

  const apply = dialog.getByRole("button", { name: /^Übernehmen\b/u });

  if (apply.query() === null) await userEvent.keyboard("{Escape}");
  else await apply.click();

  await closed(dialog);
}

/** Open an inspector field and commit its new value. */
export async function selectChoice(field: string, value: string): Promise<void> {
  await page.getByRole("button", { name: field, exact: true }).click();
  await applyChoice(field, value);
}
