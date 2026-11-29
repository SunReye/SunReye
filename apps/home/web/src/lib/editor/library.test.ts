/// <reference types="bun" />
// The core's module types as the editor's library (#957): each the datasheet the document
// carries by value, without the core's id, then the catalogue's.
import { expect, test } from "bun:test";
import { datasheetOf, libraryOf } from "./library.ts";
import { DATASHEET } from "./modules.harness.ts";

const SOURCE = { revision: "1", title: "Datasheet", url: "https://example.org/sheet.pdf" };

test("a core module type is offered as its datasheet alone", () => {
  const type = { id: 7, ...DATASHEET };

  expect(datasheetOf(type)).toEqual(DATASHEET);
});

test("the library is the core's module types, then the catalogue's sheets' modules", () => {
  const sheet = { modules: [{ ...DATASHEET, name: "Catalogued" }], source: SOURCE };

  expect(libraryOf([{ id: 7, ...DATASHEET }], { sheets: [sheet, { source: SOURCE }] })).toEqual([
    DATASHEET,
    { ...DATASHEET, name: "Catalogued" },
  ]);
});
