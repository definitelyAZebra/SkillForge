import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { printBlock } from "../codegen/gml-ast-printer";
import type { GmlBlock } from "../codegen/gml-ast";

// Path to datamine output (versioned)
const DATAMINE = join(
  __dirname,
  "../../../../stoneshard_datamine/output/0.9.4.16",
);

/**
 * Load AST JSON and GML text for a code entry, run the printer,
 * and compare the output to the decompiler's text output.
 */
function roundTrip(entryName: string) {
  const astPath = join(DATAMINE, "AST", `${entryName}.json`);
  const gmlPath = join(DATAMINE, "CodeEntries", `${entryName}.gml`);

  const ast: GmlBlock = JSON.parse(readFileSync(astPath, "utf-8"));
  const expected = readFileSync(gmlPath, "utf-8")
    .replace(/\r\n/g, "\n")
    .replace(/^\ufeff/, ""); // strip BOM
  const actual = printBlock(ast);

  expect(actual).toBe(expected);
}

describe("GmlAst printer round-trip", () => {
  it("baptism_of_fire Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_baptism_of_fire_Other_16");
  });

  it("safe_distance Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_safe_distance_Other_16");
  });

  it("excess_heat Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_excess_heat_Other_16");
  });

  it("pyromania Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_pyromania_Other_16");
  });

  it("fire_barrage Other_17", () => {
    roundTrip("gml_Object_o_skill_fire_barrage_Other_17");
  });
});
