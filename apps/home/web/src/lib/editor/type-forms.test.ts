/// <reference types="bun" />
// A type entered by hand (ADR 34, #969): its fields as the form shows them, made into the type
// `addType` takes, or the fields that keep it from being one named.
import { expect, test } from "bun:test";
import {
  MICRO_INVERTER_FORM,
  OPTIMIZER_FORM,
} from "../../../../../../packages/builder/src/editor/type-forms.ts";
import { microInverter, optimizer } from "./modules.harness.ts";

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

/** M2's values as typed in: the input block is given once, for each input. */
const MICRO_TYPED_IN = {
  maker: "Maker",
  model: "M2",
  modulesServed: "2",
  mpptMinVoltage: "16",
  mpptMaxVoltage: "60",
  startVoltage: "22",
  maxVoltage: "65",
  maxCurrent: "13",
  tracking: "tracked",
  acRating: "800",
  efficiency: "96,5",
  maxOnCircuit: "5",
};

test("a micro-inverter type entered by hand repeats its input block for each module it serves", () => {
  expect(MICRO_INVERTER_FORM.made(MICRO_TYPED_IN)).toEqual({ type: microInverter("M2", 2) });
  expect(MICRO_INVERTER_FORM.made({ ...MICRO_TYPED_IN, modulesServed: "4" })).toEqual({
    type: microInverter("M2", 4),
  });
  expect(MICRO_INVERTER_FORM.made({ ...MICRO_TYPED_IN, tracking: "series" })).toEqual({
    type: { ...microInverter("M2", 2), tracking: "series" },
  });
});

test("a micro-inverter field left blank, not a number or no choice is named, and no type is made", () => {
  expect(
    MICRO_INVERTER_FORM.made({
      ...MICRO_TYPED_IN,
      maker: "",
      startVoltage: "2l",
      modulesServed: "3",
      tracking: "parallel",
      maxOnCircuit: "5,5",
    }),
  ).toEqual({ missing: ["maker", "modulesServed", "startVoltage", "tracking", "maxOnCircuit"] });
});

test("the form asks for every value of a micro-inverter's datasheet, in its order", () => {
  expect(MICRO_INVERTER_FORM.fields.map(({ key }) => key)).toEqual(Object.keys(MICRO_TYPED_IN));
});
