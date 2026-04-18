/**
 * Import raw AST fixtures into a SkillForgeFile JSON for the dev editor.
 *
 * Reads AST files from the datamine and local fixtures, strips known
 * boilerplate patterns, extracts form fields from Create_0, groups
 * handlers into Entity objects, and outputs a loadable project file.
 *
 * Entity types:
 *   - skill: Create_0 → form extraction (EntityMeta), no canvas hooks
 *   - passive: Create_0 → form extraction + hook handlers
 *   - buff/shell/target/birth: fixture → boilerplate strip → canvas body
 *
 * Usage:
 *   npx tsx scripts/import-fixtures.ts            # default: sword tree only
 *   npx tsx scripts/import-fixtures.ts --tree sword
 *   npx tsx scripts/import-fixtures.ts --tree sword --tree pyromancy
 *   npx tsx scripts/import-fixtures.ts --tree all  # include all 22 trees
 *
 * Output: src/lib/data/seed-project.json
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { extractSkillCreate, extractIcoCreate, extractPassiveCreate } from "../src/lib/import/extract-create0";
import { extractSpellCreateMeta, extractBuffCreateMeta } from "../src/lib/import/extract-spell-buff";
import { loadResolveMaps } from "../src/lib/import/resolve";
import { resolveBodyRefs } from "../src/lib/import/resolve-refs";
import { recognizeMacros } from "../src/lib/import/recognize-macros";
import { importSkillTrees, buildTierLookup } from "../src/lib/import/import-skill-trees";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXTURE_DIR = path.join(__dirname, "../src/lib/data/fixtures");
const OUTPUT_PATH = path.join(__dirname, "../src/lib/data/seed-project.json");
const STATIC_PATH = path.join(__dirname, "../static/data/seed-project.json");
const DATAMINE_AST = path.join(
  __dirname,
  "../../stoneshard_datamine/output/0.9.4.16/AST",
);
const DATAMINE_META = path.join(
  __dirname,
  "../../stoneshard_datamine/output/0.9.4.16/meta",
);
const DATAMINE_BASE = path.join(
  __dirname,
  "../../stoneshard_datamine/output/0.9.4.16",
);

// ═══════════════════════════════════════════════════════════════
// Types (lightweight, no project imports needed)
// ═══════════════════════════════════════════════════════════════

type StripMode = "none" | "shell_onHit" | "target_onHit";

interface HandlerDef {
  /** Fixture filename (relative to FIXTURE_DIR) or datamine AST filename */
  fixture: string;
  hook: string;
  strip: StripMode;
  /** If true, load from DATAMINE_AST instead of FIXTURE_DIR */
  fromDatamine?: boolean;
}

interface EntityDef {
  objectName: string;
  kind: string;
  parent: string;
  meta?: Record<string, unknown>;
  handlers: HandlerDef[];
}

/** Skill entity: Create_0 form extraction, no canvas handlers */
interface SkillEntityDef {
  objectName: string;
  kind: "skill";
  parent: string;
}

// ═══════════════════════════════════════════════════════════════
// Skill definitions — manual curation of what to import
// ═══════════════════════════════════════════════════════════════

const ENTITIES: EntityDef[] = [
  // ── Passives (hook handlers + Create_0 form extraction) ──
  {
    objectName: "o_pass_skill_care_blade",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_care_blade_Other_17.json", hook: "onFormula", strip: "none" },
    ],
  },
  {
    objectName: "o_pass_skill_sharpened_edge",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_sharpened_edge_Other_15.json", hook: "onAttack", strip: "none" },
    ],
  },
  {
    objectName: "o_pass_skill_gloat",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_gloat_Other_19.json", hook: "onKill", strip: "none" },
      { fixture: "gml_Object_o_pass_skill_gloat_Other_20.json", hook: "onPreAttack", strip: "none" },
    ],
  },
  {
    objectName: "o_pass_skill_baptism_of_fire",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_baptism_of_fire_Other_16.json", hook: "onTurnCalc", strip: "none" },
    ],
  },
  {
    objectName: "o_pass_skill_safe_distance",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_safe_distance_Other_16.json", hook: "onTurnCalc", strip: "none" },
    ],
  },
  {
    objectName: "o_pass_skill_pyromania",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_pyromania_Other_16.json", hook: "onTurnCalc", strip: "none" },
    ],
  },
  {
    objectName: "o_pass_skill_stamina_training",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_stamina_training_Other_13.json", hook: "passiveCallback", strip: "none" },
    ],
  },
  {
    objectName: "o_pass_skill_excess_heat",
    kind: "passive",
    parent: "o_skill_passive",
    handlers: [
      { fixture: "gml_Object_o_pass_skill_excess_heat_Other_16.json", hook: "onTurnCalc", strip: "none" },
    ],
  },

  // ── Buffs (no boilerplate for onCreate/onTick) ──
  {
    objectName: "o_b_sharpened_edge",
    kind: "buff",
    parent: "o_buff",
    handlers: [
      { fixture: "gml_Object_o_b_sharpened_edge_Alarm_2.json", hook: "onCreate", strip: "none", fromDatamine: true },
      { fixture: "gml_Object_o_b_sharpened_edge_Other_10.json", hook: "onTick", strip: "none" },
    ],
  },
  {
    objectName: "o_b_fencer_stance",
    kind: "buff",
    parent: "o_buff",
    handlers: [
      { fixture: "gml_Object_o_b_fencer_stance_Other_14.json", hook: "onCallback", strip: "none" },
      { fixture: "gml_Object_o_b_fencer_stance_Other_15.json", hook: "statRecalc", strip: "none" },
      { fixture: "gml_Object_o_b_fencer_stance_Other_21.json", hook: "onPreAttack", strip: "none" },
      { fixture: "gml_Object_o_b_fencer_stance_Alarm_2.json", hook: "onCreate", strip: "none" },
    ],
  },

  // ── Birth (no boilerplate) ──
  {
    objectName: "o_cut_wave_birth",
    kind: "birth",
    parent: "o_spellbirth",
    handlers: [
      { fixture: "gml_Object_o_cut_wave_birth_Other_10.json", hook: "onSpawn", strip: "none" },
    ],
  },

  // ── Shell (with onHit boilerplate) ──
  {
    objectName: "o_cut_wave",
    kind: "shell",
    parent: "o_shell_damage",
    meta: { isWeaponAttack: true },
    handlers: [
      { fixture: "gml_Object_o_cut_wave_Other_10.json", hook: "onHit", strip: "shell_onHit" },
      { fixture: "gml_Object_o_cut_wave_Destroy_0.json", hook: "onCreate", strip: "none" },
    ],
  },

  // ── Target (with onHit boilerplate) ──
  {
    objectName: "o_advance",
    kind: "target",
    parent: "o_target_spell",
    meta: { isWeaponAttack: true },
    handlers: [
      { fixture: "gml_Object_o_advance_Alarm_0.json", hook: "onHit", strip: "target_onHit" },
    ],
  },
];

// ── Skill entities (Create_0 → form extraction, no canvas) ───
const SKILL_ENTITIES: SkillEntityDef[] = [
  { objectName: "o_skill_advance", kind: "skill", parent: "o_skill_swords" },
  { objectName: "o_skill_cleave", kind: "skill", parent: "o_skill_swords" },
  { objectName: "o_skill_fencer_stance", kind: "skill", parent: "o_skill_swords" },
  { objectName: "o_skill_keeping_distance", kind: "skill", parent: "o_skill_swords" },
];

// ═══════════════════════════════════════════════════════════════
// Boilerplate strippers
// ═══════════════════════════════════════════════════════════════

/** Check if a stmt is: if(!instance_exists(owner)) exit */
function isGuardOwnerExists(stmt: any): boolean {
  return (
    stmt?.t === "if" &&
    stmt.cond?.t === "unary" &&
    stmt.cond.op === "!" &&
    stmt.cond.value?.t === "call" &&
    stmt.cond.value.fn === "instance_exists" &&
    stmt.cond.value.args?.[0]?.name === "owner" &&
    stmt.then?.children?.length === 1 &&
    stmt.then.children[0]?.t === "exit"
  );
}

/** Check if a stmt is: category = "weapon" */
function isCategoryWeapon(stmt: any): boolean {
  return (
    stmt?.t === "assign" &&
    stmt.lhs?.t === "var" &&
    stmt.lhs.name === "category" &&
    stmt.rhs?.t === "str" &&
    stmt.rhs.value === "weapon"
  );
}

/** Check if a stmt is: if(target.object_index != o_skill_aoe_zone) { ... } */
function isAoeZoneWrap(stmt: any): boolean {
  return (
    stmt?.t === "if" &&
    stmt.cond?.t === "binary" &&
    stmt.cond.op === "!=" &&
    stmt.cond.rhs?.t === "macro" &&
    stmt.cond.rhs.name === "o_skill_aoe_zone"
  );
}

/** Check if a stmt is: if(is_middle && is_player(owner) && ...) { ... offhand ... } */
function isOffhandBlock(stmt: any): boolean {
  return (
    stmt?.t === "if" &&
    stmt.cond?.t === "short_circuit" &&
    stmt.cond.op === "&&" &&
    Array.isArray(stmt.cond.conditions) &&
    stmt.cond.conditions.some((c: any) => c?.t === "var" && c.name === "is_middle")
  );
}

/** Check if a stmt is: if(is_player(owner)) { event_user(5) ... fogrender ... } */
function isPlayerUIRefresh(stmt: any): boolean {
  return (
    stmt?.t === "if" &&
    stmt.cond?.t === "call" &&
    stmt.cond.fn === "is_player" &&
    stmt.cond.args?.[0]?.name === "owner" &&
    stmt.then?.children?.some((c: any) => c?.t === "call" && c.fn === "event_user")
  );
}

/** Check if a stmt is: event_inherited() */
function isEventInherited(stmt: any): boolean {
  return stmt?.t === "call" && stmt.fn === "event_inherited";
}

/** Check if an if condition is: instance_exists(owner) && instance_exists(target) */
function isPositiveBothExistGuard(cond: any): boolean {
  return (
    cond?.t === "short_circuit" &&
    cond.op === "&&" &&
    Array.isArray(cond.conditions) &&
    cond.conditions.length === 2 &&
    cond.conditions[0]?.t === "call" &&
    cond.conditions[0].fn === "instance_exists" &&
    cond.conditions[0].args?.[0]?.name === "owner" &&
    cond.conditions[1]?.t === "call" &&
    cond.conditions[1].fn === "instance_exists" &&
    cond.conditions[1].args?.[0]?.name === "target"
  );
}

/**
 * Strip shell/aoe onHit boilerplate:
 * 1. Skip guard: if(!instance_exists(owner)) exit
 * 2. Skip category: category = "weapon"
 * 3. Unwrap aoe zone if: if(target.object_index != zone) { body }
 * 4. Remove offhand block suffix
 */
function stripShellOnHit(children: any[]): any[] {
  let start = 0;

  // Skip guard
  if (start < children.length && isGuardOwnerExists(children[start])) {
    start++;
  }
  // Skip category
  if (start < children.length && isCategoryWeapon(children[start])) {
    start++;
  }

  const rest = children.slice(start);

  // Check for aoe zone wrap
  if (rest.length > 0 && isAoeZoneWrap(rest[0])) {
    // Canvas body is inside the then block
    const innerBody = rest[0].then.children;
    // Remaining items after the aoe wrap are suffix (offhand etc)
    return innerBody;
  }

  // No aoe wrap — filter out offhand block
  return rest.filter((s: any) => !isOffhandBlock(s));
}

/**
 * Strip target onHit boilerplate:
 * Pattern: if(exists(owner) && exists(target)) { ...body... } else { event_inherited() }
 * Extract then-body, remove trailing playerUIRefresh + event_inherited
 */
function stripTargetOnHit(children: any[]): any[] {
  if (
    children.length === 1 &&
    children[0].t === "if" &&
    isPositiveBothExistGuard(children[0].cond)
  ) {
    const body = [...children[0].then.children];

    // Remove trailing event_inherited()
    while (body.length > 0 && isEventInherited(body[body.length - 1])) {
      body.pop();
    }
    // Remove trailing playerUIRefresh
    while (body.length > 0 && isPlayerUIRefresh(body[body.length - 1])) {
      body.pop();
    }

    return body;
  }

  // Fallback: return as-is
  console.warn("  ⚠️  target_onHit pattern not matched, returning raw body");
  return children;
}

/**
 * Extract canvas body from a fixture's top-level block.
 */
function extractCanvasBody(block: any, strip: StripMode): any[] {
  if (block.t !== "block") {
    throw new Error(`Expected block, got ${block.t}`);
  }

  const children = block.children;

  switch (strip) {
    case "none":
      return children;
    case "shell_onHit":
      return stripShellOnHit(children);
    case "target_onHit":
      return stripTargetOnHit(children);
  }
}

// ═══════════════════════════════════════════════════════════════
// AST loading helpers
// ═══════════════════════════════════════════════════════════════

function loadFixture(filename: string, fromDatamine?: boolean): any {
  const dir = fromDatamine ? DATAMINE_AST : FIXTURE_DIR;
  const filePath = path.join(dir, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function loadDatamineAst(entryName: string): any {
  return loadFixture(`${entryName}.json`, true);
}

/**
 * Extract buff meta from Alarm_2 using ds_map_add(data, key, value) pattern.
 * Returns { buffPreAtr: [...] } or null if no ds_map_add calls found.
 */
function extractBuffAlarm2Meta(block: any): any {
  const children: any[] = block.children ?? block;
  const assigns: { name: string; value: unknown }[] = [];

  for (const stmt of children) {
    if (stmt.t === "call" && stmt.fn === "ds_map_add") {
      const args = stmt.args ?? [];
      // ds_map_add(data, "key", value)
      if (args.length >= 3 && args[0]?.t === "var" && args[0].name === "data" && args[1]?.t === "str") {
        assigns.push({ name: args[1].value, value: args[2] });
      }
    }
  }

  if (assigns.length === 0) return null;
  return { buffPreAtr: assigns };
}

// ═══════════════════════════════════════════════════════════════
// Main
// ═══════════════════════════════════════════════════════════════

/** Count macro_call nodes recursively in a body. */
function countMacroCalls(body: any[]): number {
  let count = 0;
  for (const s of body) {
    if (s.t === "macro_call") count++;
    if (s.then?.children) count += countMacroCalls(s.then.children);
    if (s.else?.children) count += countMacroCalls(s.else.children);
    if (s.elseBody?.children) count += countMacroCalls(s.elseBody.children);
    if (s.body?.children) count += countMacroCalls(s.body.children);
    if (s.children) count += countMacroCalls(s.children);
  }
  return count;
}

function main() {
  const maps = loadResolveMaps(DATAMINE_META);
  const entities: any[] = [];
  let totalHandlers = 0;
  let strippedHandlers = 0;
  let skillEntities = 0;

  // ── Handler-based entities (buff, shell, target, birth, passive) ──
  for (const def of ENTITIES) {
    const handlers: any[] = [];

    for (const hDef of def.handlers) {
      let raw: any;
      try {
        raw = loadFixture(hDef.fixture, hDef.fromDatamine);
      } catch {
        console.error(`  ❌ Missing fixture: ${hDef.fixture}`);
        continue;
      }

      const resolved = resolveBodyRefs(extractCanvasBody(raw, hDef.strip), maps);
      const body = recognizeMacros(resolved);

      const beforeCount = raw.children?.length ?? 0;
      const afterCount = body.length;
      const macroCount = countMacroCalls(body);

      if (macroCount > 0) {
        console.log(
          `  🧩 ${hDef.hook}: ${macroCount} macro_call(s) recognized`
        );
      }

      if (hDef.strip !== "none") {
        console.log(
          `  🔧 ${hDef.fixture} [${hDef.strip}]: ${beforeCount} → ${afterCount} stmts`
        );
        strippedHandlers++;
      }

      handlers.push({
        hook: hDef.hook,
        body,
      });
      totalHandlers++;
    }

    const entity: any = {
      kind: def.kind,
      objectName: def.objectName,
      parent: def.parent,
      handlers,
    };
    if (def.meta) {
      entity.meta = def.meta;
    }

    // Passive entities: also extract Create_0 form fields
    if (def.kind === "passive") {
      const createAstName = `gml_Object_${def.objectName}_Create_0`;
      try {
        const createAst = loadDatamineAst(createAstName);
        const passiveMeta = extractPassiveCreate(createAst, maps);
        entity.meta = { ...(entity.meta ?? {}), ...passiveMeta };
        const fields = Object.keys(passiveMeta).length;
        if (fields > 0) {
          console.log(`  📋 ${def.objectName}: ${fields} form field(s) from Create_0`);
        }
      } catch {
        // Create_0 may not exist for some passives (inherits from parent)
      }
    }

    // Spell entities (target/shell/birth): extract Create_0 form fields
    if (["target", "shell", "birth"].includes(def.kind)) {
      const createAstName = `gml_Object_${def.objectName}_Create_0`;
      try {
        const createAst = loadDatamineAst(createAstName);
        // Resolve numeric refs in the AST before extraction
        const resolved = { ...createAst, children: resolveBodyRefs(createAst.children, maps) };
        const spellMeta = extractSpellCreateMeta(resolved, maps);
        const fieldCount = Object.keys(spellMeta).length;
        if (fieldCount > 0) {
          entity.meta = { ...(entity.meta ?? {}), ...spellMeta };
          console.log(`  📋 ${def.objectName}: spell Create_0 → ${fieldCount} meta group(s)`);
        }
      } catch {
        // Create_0 may not exist
      }
    }

    // Buff entities: extract buff meta from Create_0 or Alarm_2
    if (def.kind === "buff") {
      let buffMeta: any = null;

      // Try Create_0 first (scr_buff_atr pattern)
      try {
        const createAst = loadDatamineAst(`gml_Object_${def.objectName}_Create_0`);
        const resolved = { ...createAst, children: resolveBodyRefs(createAst.children, maps) };
        buffMeta = extractBuffCreateMeta(resolved, maps);
      } catch { /* Create_0 may not exist */ }

      // If Create_0 had nothing, try Alarm_2 (ds_map_add pattern)
      if (!buffMeta) {
        try {
          const alarm2Ast = loadDatamineAst(`gml_Object_${def.objectName}_Alarm_2`);
          const resolved = { ...alarm2Ast, children: resolveBodyRefs(alarm2Ast.children, maps) };
          buffMeta = extractBuffAlarm2Meta(resolved);
        } catch { /* Alarm_2 may not exist */ }
      }

      if (buffMeta) {
        entity.meta = { ...(entity.meta ?? {}), ...buffMeta };
        const fields = Object.keys(buffMeta).length;
        console.log(`  📋 ${def.objectName}: buff meta → ${fields} meta group(s)`);
      }
    }

    entities.push(entity);

    console.log(
      `✅ ${def.objectName} (${def.kind}): ${handlers.length} handler(s)`
    );
  }

  // ── Skill entities (Create_0 → form extraction, no canvas) ──
  for (const def of SKILL_ENTITIES) {
    const skillAstName = `gml_Object_${def.objectName}_Create_0`;
    const icoAstName = `gml_Object_${def.objectName}_ico_Create_0`;

    let skillMeta: Record<string, unknown> = {};
    let icoMeta: Record<string, unknown> = {};

    try {
      const skillAst = loadDatamineAst(skillAstName);
      skillMeta = { ...extractSkillCreate(skillAst, maps) };
    } catch (e: any) {
      console.error(`  ❌ ${skillAstName}: ${e.message}`);
    }

    try {
      const icoAst = loadDatamineAst(icoAstName);
      icoMeta = { ...extractIcoCreate(icoAst, maps) };
    } catch (e: any) {
      console.error(`  ❌ ${icoAstName}: ${e.message}`);
    }

    // Merge skill + ico meta (ico provides unlock fields)
    const meta = { ...skillMeta, ...icoMeta };

    entities.push({
      kind: def.kind,
      objectName: def.objectName,
      parent: def.parent,
      meta,
      handlers: [], // Skill entities have no canvas handlers
    });

    skillEntities++;
    const fields = Object.keys(meta).length;
    console.log(
      `✅ ${def.objectName} (skill): ${fields} form field(s) extracted`
    );
  }

  // ── Skill tree import ──
  console.log("\n── Skill Trees ──");
  const treesJson = JSON.parse(
    fs.readFileSync(path.join(DATAMINE_BASE, "skill_trees.json"), "utf-8"),
  );
  const tierInitGml = fs.readFileSync(
    path.join(DATAMINE_BASE, "CodeEntries", "gml_GlobalScript_scr_skill_tier_init.gml"),
    "utf-8",
  );
  const objectIndexMap = JSON.parse(
    fs.readFileSync(path.join(DATAMINE_META, "object_index_map.json"), "utf-8"),
  );
  const allTrees = importSkillTrees(treesJson, tierInitGml, objectIndexMap);

  // Parse --tree flags (default: sword only)
  const { values } = parseArgs({
    options: { tree: { type: "string", multiple: true } },
    strict: false,
  });
  const requestedTrees = (values.tree as string[] | undefined) ?? ["sword"];
  const includeAll = requestedTrees.includes("all");
  const skillTrees = includeAll
    ? allTrees
    : allTrees.filter((t) => requestedTrees.includes(t.id));

  if (!includeAll && skillTrees.length !== requestedTrees.length) {
    const found = new Set(skillTrees.map((t) => t.id));
    const missing = requestedTrees.filter((id) => !found.has(id));
    console.warn(`⚠️  Unknown tree IDs: ${missing.join(", ")}`);
    console.warn(`   Available: ${allTrees.map((t) => t.id).join(", ")}`);
  }
  console.log(`✅ ${skillTrees.length} skill tree(s) included in seed (${allTrees.length} total in datamine)`);
  for (const tree of skillTrees) {
    console.log(`   ${tree.id}: ${tree.nodes.length} nodes, ${tree.edges.length} edges, ${tree.tiers.length} tiers`);
  }

  // ── Populate entity.meta.unlockTier from tier membership ──
  // Use allTrees (not just seed trees) so all entities get tier data
  const tierLookup = buildTierLookup(allTrees);
  let tierAssigned = 0;
  for (const entity of entities) {
    // Try the ico object name (skills reference as o_skill_xxx_ico in tiers)
    const icoName = entity.objectName.replace(/^o_skill_/, "o_skill_") + "_ico";
    const tierVar = tierLookup.get(icoName) ?? tierLookup.get(entity.objectName);
    if (tierVar && entity.meta) {
      entity.meta.unlockTier = tierVar;
      tierAssigned++;
    }
  }
  if (tierAssigned > 0) {
    console.log(`✅ ${tierAssigned} entities assigned unlockTier from tier data`);
  }

  // ── Populate entity.meta.branch from tree membership ──
  // Use allTrees so even pyromancy entities get their branch
  const branchLookup = new Map<string, string>();
  for (const tree of allTrees) {
    for (const node of tree.nodes) {
      branchLookup.set(node.object, tree.displayText);
    }
  }
  let branchAssigned = 0;
  for (const entity of entities) {
    const icoName = entity.objectName.replace(/^o_skill_/, "o_skill_") + "_ico";
    const branch = branchLookup.get(icoName) ?? branchLookup.get(entity.objectName);
    if (branch && entity.meta && !entity.meta.branch) {
      entity.meta.branch = branch;
      branchAssigned++;
    }
  }
  if (branchAssigned > 0) {
    console.log(`✅ ${branchAssigned} entities assigned branch from tree data`);
  }

  const output = {
    version: 1,
    entities,
    skillTrees,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2));
  fs.writeFileSync(STATIC_PATH, JSON.stringify(output, null, 2));
  console.log(
    `\n📦 Output: ${path.relative(process.cwd(), OUTPUT_PATH)}`
  );
  console.log(
    `   → also: ${path.relative(process.cwd(), STATIC_PATH)}`
  );
  console.log(
    `   ${entities.length} entities (${skillEntities} skill), ${totalHandlers} handlers (${strippedHandlers} stripped)`
  );
}

main();
