/// <reference types="bun" />
// A type entered by hand (ADR 34, #969): its fields as the form shows them, made into the type
// `addType` takes, or the fields that keep it from being one named.
import { expect, test } from "bun:test";
import { OPTIMIZER_FORM } from "../../../../../../packages/builder/src/editor/type-forms.ts";
import { optimizer } from "./modules.harness.ts";

/** P2's values as typed in, a German decimal comma in its efficiency. */
const TYPED_IN = {
  maker: " Maker ",
  model: "P2",
  modulesServed: "2",
  maxInputVoltage: "125",
  maxInputCurrent: "14.5",
  maxInputPower: "900",
  maxOutputVoltage: "80",
  maxOutputCurrent: "15",
  conversion: "buckAndBoost",
  inputs: "series",
  efficiency: "98,8",
};

test("an optimizer type entered by hand is made of its fields, a decimal comma read as a point", () => {
  expect(OPTIMIZER_FORM.made(TYPED_IN)).toEqual({ type: optimizer("P2", 2) });
});

test("a field left blank, not a number or no choice is named, and no type is made", () => {
  expect(
    OPTIMIZER_FORM.made({
      ...TYPED_IN,
      model: " ",
      maxInputPower: "9OO",
      inputs: "parallel",
      efficiency: "",
    }),
  ).toEqual({ missing: ["model", "maxInputPower", "inputs", "efficiency"] });
});

test("the form asks for every value of an optimizer's datasheet, in its order", () => {
  expect(OPTIMIZER_FORM.fields.map(({ key }) => key)).toEqual(Object.keys(TYPED_IN));
});
