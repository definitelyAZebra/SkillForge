/**
 * Extract buff-channel stat keys from stoneshard_datamine attribute_sources.json.
 *
 * These are all stat keys that can be used in:
 *   - Passive skill Other_17 (ds_map_replace on self.data)
 *   - Buff Other_15 (ds_map_replace on target.data)
 *   - Any entity aggregated by scr_player_buff_buffer()
 *
 * The buff channel is identified by slot_groups containing "buff" in attribute_sources.json.
 *
 * Reads:
 *   - stoneshard_datamine/output/attribute_sources.json
 *
 * Outputs:
 *   - src/lib/data/buff-stat-keys.ts — typed constant array for UI validation/autocomplete
 *
 * Regenerate: `npx tsx scripts/extract-buff-stats.ts`
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATAMINE_OUTPUT = path.resolve(__dirname, "../../stoneshard_datamine/output");
const ATTR_JSON = path.join(DATAMINE_OUTPUT, "attribute_sources.json");
const OUT_FILE = path.resolve(__dirname, "../src/lib/data/buff-stat-keys.ts");

// ── Read attribute_sources.json ─────────────────────────────

interface AttrEntry {
  surface_calls: string[];
  slot_groups: string[];
  equip_slots: string[];
  has_efficiency: boolean;
  has_body_parts: boolean;
  clamp: [number, number] | null;
}

interface AttrSourcesJson {
  _meta: unknown;
  attributes: Record<string, AttrEntry>;
  legacy_groups: unknown;
  consumable_instant_cases: unknown;
}

const raw: AttrSourcesJson = JSON.parse(
  fs.readFileSync(ATTR_JSON, "utf-8"),
);

// ── Filter buff-channel keys ────────────────────────────────

const buffKeys: string[] = [];

for (const [key, entry] of Object.entries(raw.attributes)) {
  if (entry.slot_groups?.includes("buff")) {
    buffKeys.push(key);
  }
}

buffKeys.sort();

// ── Generate TypeScript ─────────────────────────────────────

const lines = [
  "/**",
  " * All stat keys that flow through the buff/passive channel (scr_buff_param).",
  " *",
  " * These keys are valid for:",
  " *   - Passive skill statRecalc (Other_17): ds_map_replace(data, key, value)",
  " *   - Buff stat modifiers (Other_15): ds_map_replace(other.data, key, expr)",
  " *   - Any entity aggregated by scr_player_buff_buffer()",
  " *",
  ` * Source: stoneshard_datamine/output/attribute_sources.json (${buffKeys.length} keys)`,
  " * Regenerate: `npx tsx scripts/extract-buff-stats.ts`",
  " */",
  "",
  "export const BUFF_STAT_KEYS = [",
  ...buffKeys.map((k) => `  "${k}",`),
  "] as const;",
  "",
  "export type BuffStatKey = (typeof BUFF_STAT_KEYS)[number];",
  "",
];

fs.writeFileSync(OUT_FILE, lines.join("\n"), "utf-8");
console.log(`Written ${OUT_FILE} (${buffKeys.length} buff-channel stat keys)`);
