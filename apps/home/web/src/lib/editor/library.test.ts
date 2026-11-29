/// <reference types="bun" />
// The core's module types as the editor's library (#957): each the datasheet the document
// carries by value, without the core's id.
import { expect, test } from "bun:test";
import { datasheetOf } from "./library.ts";
import { DATASHEET } from "./modules.harness.ts";

test("a core module type is offered as its datasheet alone", () => {
  expect(datasheetOf({ id: 7, ...DATASHEET })).toEqual(DATASHEET);
});
