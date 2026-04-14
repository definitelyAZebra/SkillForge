/**
 * Shared test utilities for loading datamine GML and comparing codegen output.
 */
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const DATAMINE = join(
  __dirname,
  "../../../../stoneshard_datamine/output/0.9.4.16",
);

const CODE_ENTRIES = join(DATAMINE, "CodeEntries");

/** Normalize GML for comparison: trim trailing whitespace, remove empty lines. */
export function normalize(gml: string): string {
  return gml
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .join("\n");
}

/**
 * Load datamine GML by filename (e.g. "gml_Object_o_pass_skill_X_Other_16.gml").
 * Returns normalized string, or null if the file doesn't exist.
 */
export function loadDatamineGml(filename: string): string | null {
  const path = join(CODE_ENTRIES, filename);
  if (!existsSync(path)) return null;
  return readFileSync(path, "utf-8")
    .replace(/\r\n/g, "\n")
    .replace(/^\ufeff/, "");
}

/**
 * Check that each generated event matches its datamine counterpart exactly.
 * Skips Create_0 events (different codegen path) and events without datamine files.
 * Returns list of { filename, status, detail? } for reporting.
 */
export function checkDatamineRT(
  events: { filename: string; code: string }[],
  opts?: { includeCreate0?: boolean },
): { filename: string; status: "pass" | "skip" | "fail"; detail?: string }[] {
  return events.map((event) => {
    if (!opts?.includeCreate0 && event.filename.includes("Create_0")) {
      return { filename: event.filename, status: "skip" as const };
    }
    const datamine = loadDatamineGml(event.filename);
    if (datamine === null) {
      return { filename: event.filename, status: "skip" as const, detail: "no datamine file" };
    }
    const actual = normalize(event.code);
    const expected = normalize(datamine);
    if (actual === expected) {
      return { filename: event.filename, status: "pass" as const };
    }
    return {
      filename: event.filename,
      status: "fail" as const,
      detail: `Mismatch:\n--- expected (datamine) ---\n${expected}\n--- actual (codegen) ---\n${actual}`,
    };
  });
}
