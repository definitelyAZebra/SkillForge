/**
 * Extract skill tree data from stoneshard_datamine output.
 *
 * Reads:
 *   - meta/object_index_map.json — asset ID → object name
 *   - meta/object_tree.json — parent/child relationships
 *   - CodeEntries/gml_Object_o_skill_category_*_Create_0.gml — skill lists + metadata
 *   - CodeEntries/gml_Object_o_skill_category_*_Other_24.gml — layout positions
 *   - textloader/skills/skill_name_text.json — display names (en/zh)
 *
 * Outputs:
 *   - src/lib/data/skill-trees.json — structured skill tree data for UI consumption
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATAMINE = path.resolve(__dirname, "../../stoneshard_datamine/output");
const CODE = path.join(DATAMINE, "CodeEntries");
const META = path.join(DATAMINE, "meta");
const TEXT = path.join(DATAMINE, "textloader/skills");

// ── Load lookups ────────────────────────────────────────────

const objectIndexMap: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(META, "object_index_map.json"), "utf-8"),
);

const objectTree: Record<string, string[]> = JSON.parse(
  fs.readFileSync(path.join(META, "object_tree.json"), "utf-8"),
);

const skillNameText: Record<string, Record<string, string>> = JSON.parse(
  fs.readFileSync(path.join(TEXT, "skill_name_text.json"), "utf-8"),
);

// Reverse map: object name → asset ID
const nameToId: Record<string, number> = {};
for (const [id, name] of Object.entries(objectIndexMap)) {
  nameToId[name] = Number(id);
}

// ── Category hierarchy ──────────────────────────────────────

// Parent categories listed in object_tree
const WEAPON_CHILDREN = objectTree["o_skill_category_weapon"] ?? [];
const MAGIC_CHILDREN = objectTree["o_sklill_category_magic"] ?? [];
const UTILITY_CHILDREN = objectTree["o_skill_category_utility"] ?? [];

function getParentGroup(catObj: string): "weapon" | "magic" | "utility" | "other" {
  if (WEAPON_CHILDREN.includes(catObj)) return "weapon";
  if (MAGIC_CHILDREN.includes(catObj)) return "magic";
  if (UTILITY_CHILDREN.includes(catObj)) return "utility";
  return "other";
}

// ── Parse category Create_0 ────────────────────────────────

interface RawCategory {
  objectName: string;
  displayName: string;
  skillIds: number[];
  branchSprite?: number;
  skillAchievement?: string;
  parentGroup: "weapon" | "magic" | "utility" | "other";
}

function parseCreate0(catObjName: string): RawCategory | null {
  const filename = `gml_Object_${catObjName}_Create_0.gml`;
  const filepath = path.join(CODE, filename);
  if (!fs.existsSync(filepath)) return null;

  const code = fs.readFileSync(filepath, "utf-8");

  // text = "Swords";
  const textMatch = code.match(/text\s*=\s*"([^"]+)"/);
  const displayName = textMatch?.[1] ?? catObjName;

  // skill = [6369, 6370, ...];
  const skillMatch = code.match(/skill\s*=\s*\[([^\]]+)\]/);
  const skillIds = skillMatch
    ? skillMatch[1].split(",").map((s) => Number(s.trim())).filter((n) => !isNaN(n))
    : [];

  // branch_sprite = 230;
  const spriteMatch = code.match(/branch_sprite\s*=\s*(\d+)/);
  const branchSprite = spriteMatch ? Number(spriteMatch[1]) : undefined;

  // skill_achievement = "Steel_For_Humans";
  const achieveMatch = code.match(/skill_achievement\s*=\s*"([^"]+)"/);
  const skillAchievement = achieveMatch?.[1];

  return {
    objectName: catObjName,
    displayName,
    skillIds,
    branchSprite,
    skillAchievement,
    parentGroup: getParentGroup(catObjName),
  };
}

// ── Parse category Other_24 ────────────────────────────────

interface RawSkillPoint {
  varName: string;
  assetId: number;
  x: number;
  y: number;
}

interface RawConnection {
  targetVar: string;
  prereqVars: string[];
}

interface RawLayout {
  points: RawSkillPoint[];
  connections: RawConnection[];
}

function parseOther24(catObjName: string): RawLayout | null {
  const filename = `gml_Object_${catObjName}_Other_24.gml`;
  const filepath = path.join(CODE, filename);
  if (!fs.existsSync(filepath)) return null;

  const code = fs.readFileSync(filepath, "utf-8");

  // var _cleave = new ctr_SkillPoint(connectionsRender, 6369, 31, 55);
  const pointRegex = /var\s+(\w+)\s*=\s*new\s+ctr_SkillPoint\s*\(\s*connectionsRender\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g;
  const points: RawSkillPoint[] = [];
  let m: RegExpExecArray | null;
  while ((m = pointRegex.exec(code)) !== null) {
    points.push({
      varName: m[1],
      assetId: Number(m[2]),
      x: Number(m[3]),
      y: Number(m[4]),
    });
  }

  // _gloat.addConnectedPoints([_cleave, _fencerStance]);
  const connRegex = /(\w+)\.addConnectedPoints\s*\(\s*\[([^\]]+)\]\s*\)/g;
  const connections: RawConnection[] = [];
  while ((m = connRegex.exec(code)) !== null) {
    connections.push({
      targetVar: m[1],
      prereqVars: m[2].split(",").map((s) => s.trim()),
    });
  }

  return { points, connections };
}

// ── Resolve skill name ──────────────────────────────────────

function resolveSkillName(assetId: number): { objectName: string; en: string; zh: string } | null {
  const objectName = objectIndexMap[String(assetId)];
  if (!objectName) return null;

  // Try to find display name. Object might be _ico or pass_skill_
  // Strip prefixes to find text key
  let textKey = objectName
    .replace(/^o_skill_/, "")
    .replace(/^o_pass_skill_/, "")
    .replace(/_ico$/, "");

  // Try exact match first, then case-insensitive
  let entry = skillNameText[textKey];
  if (!entry) {
    const lower = textKey.toLowerCase();
    const found = Object.keys(skillNameText).find((k) => k.toLowerCase() === lower);
    if (found) entry = skillNameText[found];
  }

  return {
    objectName,
    en: entry?.en ?? textKey,
    zh: entry?.zh ?? textKey,
  };
}

// ── Build output ────────────────────────────────────────────

interface OutputSkillNode {
  objectName: string;
  assetId: number;
  varName: string;
  x: number;
  y: number;
  displayName: { en: string; zh: string };
  prerequisites: string[];  // varNames of prerequisite skills
}

interface OutputCategory {
  objectName: string;
  displayName: string;
  parentGroup: "weapon" | "magic" | "utility" | "other";
  branchSprite?: number;
  skillAchievement?: string;
  nodes: OutputSkillNode[];
}

// Leaf categories (actual skill trees, not parent groupings)
const SKIP = new Set([
  "o_skill_category_weapon",
  "o_skill_category_utility",
  "o_sklill_category_magic",
  "o_skill_category",
  "o_skill_category_mob_skill",
  "o_skill_category_mob_skill_2",
  "o_skill_category_basic_skills",
  "o_skill_category_class_skills",
  "o_skill_category_medicine",
]);

const allLeafCategories = [
  ...WEAPON_CHILDREN,
  ...MAGIC_CHILDREN,
  ...UTILITY_CHILDREN,
];

const output: OutputCategory[] = [];

for (const catObj of allLeafCategories) {
  const create = parseCreate0(catObj);
  if (!create) {
    console.warn(`SKIP: ${catObj} — no Create_0`);
    continue;
  }

  const layout = parseOther24(catObj);
  const nodes: OutputSkillNode[] = [];

  if (layout) {
    // Use Other_24 layout (has positions + connections)
    for (const pt of layout.points) {
      const resolved = resolveSkillName(pt.assetId);
      const conn = layout.connections.find((c) => c.targetVar === pt.varName);
      nodes.push({
        objectName: resolved?.objectName ?? `asset_${pt.assetId}`,
        assetId: pt.assetId,
        varName: pt.varName,
        x: pt.x,
        y: pt.y,
        displayName: {
          en: resolved?.en ?? `Unknown(${pt.assetId})`,
          zh: resolved?.zh ?? `Unknown(${pt.assetId})`,
        },
        prerequisites: conn?.prereqVars ?? [],
      });
    }
  } else {
    // Fallback: Create_0 only (no layout info)
    for (let i = 0; i < create.skillIds.length; i++) {
      const id = create.skillIds[i];
      const resolved = resolveSkillName(id);
      nodes.push({
        objectName: resolved?.objectName ?? `asset_${id}`,
        assetId: id,
        varName: `_skill_${i}`,
        x: 24 + (i % 3) * 38,
        y: 55 + Math.floor(i / 3) * 56,
        displayName: {
          en: resolved?.en ?? `Unknown(${id})`,
          zh: resolved?.zh ?? `Unknown(${id})`,
        },
        prerequisites: [],
      });
    }
  }

  output.push({
    objectName: catObj,
    displayName: create.displayName,
    parentGroup: create.parentGroup,
    branchSprite: create.branchSprite,
    skillAchievement: create.skillAchievement,
    nodes,
  });
}

// Sort: weapon → magic → utility
const groupOrder = { weapon: 0, magic: 1, utility: 2, other: 3 };
output.sort((a, b) => groupOrder[a.parentGroup] - groupOrder[b.parentGroup]);

// ── Write output ────────────────────────────────────────────

const outDir = path.resolve(__dirname, "../src/lib/data");
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const outPath = path.join(outDir, "skill-trees.json");
fs.writeFileSync(outPath, JSON.stringify(output, null, 2), "utf-8");

console.log(`\nWrote ${outPath}`);
console.log(`Categories: ${output.length}`);
console.log(`Total nodes: ${output.reduce((s, c) => s + c.nodes.length, 0)}`);

// Summary
for (const cat of output) {
  console.log(`  ${cat.parentGroup.padEnd(8)} ${cat.objectName.padEnd(45)} ${cat.displayName.padEnd(20)} ${cat.nodes.length} nodes`);
}
