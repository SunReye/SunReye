/// <reference types="bun" />
// The roof view and the faces modules cover (ADR 32 *Roof view*, #966): a click on a module of
// another face jumps to that face's roof view, and Lay row's press on another face selects it
// there. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { clickAt, key } from "./editor.harness.ts";
import { DATASHEET } from "./modules.harness.ts";
import { EAST, ON_EAST, ON_SOUTH, onModule } from "./roof-view.harness.ts";

test("in Select a click on a module of another face jumps to that face's roof view", () => {
  const { editor, engine } = onModule();

  engine.apply({ op: "addType", type: { kind: "module", ...DATASHEET } });
  engine.apply({ op: "fillFace", face: EAST });
  clickAt(editor, ON_SOUTH);
  clickAt(editor, ON_EAST);

  const [module] = editor.view.selection;

  expect(engine.elements().find(({ id }) => id === module)?.kind).toBe("module");
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: EAST });
});

test("in Lay row a press on another roof face selects it and jumps to its roof view", () => {
  const { editor, engine } = onModule();

  engine.apply({ op: "addType", type: { kind: "module", ...DATASHEET } });
  clickAt(editor, ON_SOUTH);
  key(editor, "p");
  clickAt(editor, ON_EAST);

  expect(editor.view.mode).toBe("layRow");
  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.selection).toEqual([EAST]);
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: EAST });
  expect(engine.elements().filter(({ kind }) => kind === "module")).toEqual([]);

  // Then a tap on it lays there.
  clickAt(editor, ON_EAST);

  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(1);
});
