/**
 * DSL → GML codegen.
 *
 * Compiles DslEntity → GeneratedEvent[] (filename + GML code pairs).
 *
 * Architecture:
 *   conditionToAst()  — Condition → GmlExpr
 *   actionToAst()     — Action verb → GmlStmt[]
 *   blockToAst()      — Block (if/action/repeat/raw) → GmlStmt[]
 *   emitEvent()       — EventHandler + slot boilerplate → GeneratedEvent
 *   generateDsl()     — DslEntity → GeneratedEvent[] (main entry)
 */

import type {
  DslEntity,
  EventHandler,
  EventSlot,
  Block,
  Action,
  Condition,
  TargetRef,
  StateVar,
  HandlerGuard,
  ChargeConfig,
  SpawnPattern,
} from "../schema/dsl";
import type { Expr } from "../schema/expr";
import { exprToAst as _rawExprToAst, refPathToAst } from "./expr-to-ast";
import type { GmlStmt, GmlExpr, GmlBlock } from "./gml-ast";
import { g } from "./gml-ast";
import { printBlock } from "./gml-ast-printer";
import type { GeneratedEvent } from "./generate-skill";

// ── Codegen context ──────────────────────────────────────────

export interface CodegenContext {
  /** The data map reference — "data" normally, "other.data" inside with(target) */
  dataRef: string;
  /** Current event slot name, for event_inherited annotation */
  slot: string | undefined;
  /** Ref path transform — rewrites "target.X", "owner.X" etc in different scopes */
  refTransform?: (path: string) => string;
}

const DEFAULT_CTX: CodegenContext = { dataRef: "data", slot: undefined };

/** Slot-aware annotation for event_inherited() — describes what the base class does */
const INHERITED_ANNOTATION: Record<string, string> = {
  // Spell: base class resolves damage via scr_skill_damage
  "spell.onHit":        "base: damage resolve",
  "spell.ext1":         "base: ext1 handler",
  "spell.ext2":         "base: ext2 handler",
  // Passive: chain to parent passive
  "passive.formula":    "base: parent formula chain",
  "passive.onCast":     "base: parent onCast chain",
  "passive.onDefend":   "base: parent onDefend chain",
  "passive.onAttack":   "base: parent onAttack chain",
  "passive.onTurnCalc": "base: parent onTurnCalc chain",
  "passive.onLearn":    "base: parent onLearn chain",
  "passive.onKill":     "base: parent onKill chain",
  "passive.onPreAttack":"base: parent onPreAttack chain",
  "passive.onDamaged":  "base: parent onDamaged chain",
  "passive.onDealDamage":"base: parent onDealDamage chain",
  // Buff: base class tick/cleanup
  "buff.onTick":        "base: buff tick processing",
  "buff.onDamageTaken": "base: damage taken processing",
  "buff.onDealDamage":  "base: deal damage processing",
  "buff.onHitReceived": "base: hit received processing",
  "buff.onCallback":    "base: callback processing",
  "buff.statRecalc":    "base: stat recalc chain",
  "buff.onPreAttack":   "base: pre-attack processing",
  "buff.onKill":        "base: on-kill processing",
  // Tile: base class damage/tick
  "tile.onTick":        "base: tile tick",
  "tile.onHit":         "base: tile damage resolve",
  "tile.onExpire":      "base: tile expire cleanup",
};

/** Apply ref transform from context, then convert Expr to AST */
function exprToAst(expr: Expr, ctx: CodegenContext = DEFAULT_CTX): GmlExpr {
  if (!ctx.refTransform) return _rawExprToAst(expr);
  return _rawExprToAst(transformExpr(expr, ctx.refTransform));
}

/** Convert a TargetRef to a GmlExpr AST node */
function targetRefToAst(ref: TargetRef, ctx: CodegenContext = DEFAULT_CTX): GmlExpr {
  const base = (() => {
    switch (ref) {
      case "owner":  return "owner";
      case "target": return "target";
      case "self":   return "id";
      case "point":  return "point";
    }
  })();
  const resolved = ctx.refTransform ? ctx.refTransform(base) : base;
  return refPathToAst(resolved);
}

function transformExpr(expr: Expr, fn: (path: string) => string): Expr {
  switch (expr.t) {
    case "lit": return expr;
    case "ref": return { t: "ref", path: fn(expr.path) };
    case "binop": return { ...expr, l: transformExpr(expr.l, fn), r: transformExpr(expr.r, fn) };
    case "unop": return { ...expr, e: transformExpr(expr.e, fn) };
    case "call": return { ...expr, args: expr.args.map(a => transformExpr(a, fn)) };
    case "cond": return { ...expr, test: transformExpr(expr.test, fn), then: transformExpr(expr.then, fn), else: transformExpr(expr.else, fn) };
    case "nearby_count": return { ...expr, range: transformExpr(expr.range, fn) };
    case "buff_count": return expr;
    case "equip_ratio": return expr;
  }
}

// ── Slot configuration ──────────────────────────────────────

interface SlotConfig {
  /** GML event suffix, e.g. "Other_17" */
  event: string;
  /** Where to place event_inherited() */
  inheritedPos: "start" | "end" | "none";
  /** Guard conditions to wrap around the body (outermost first) */
  guards: string[];
  /** Wrap body in with(target) — buff.statRecalc needs this for stat formulas */
  withTarget?: boolean;
  /** Lines auto-injected inside guards before user blocks (e.g. ds_map_clear) */
  preamble?: string[];
}

const SLOT_CONFIG: Record<string, SlotConfig> = {
  // Passive slots
  "passive.formula":      { event: "Other_17", inheritedPos: "end",   guards: ["is_open"], preamble: ["ds_map_clear(data);"] },
  "passive.onCast":       { event: "Other_13", inheritedPos: "start", guards: ["is_open"] },
  "passive.onDefend":     { event: "Other_14", inheritedPos: "start", guards: ["is_open"] },
  "passive.onAttack":     { event: "Other_15", inheritedPos: "start", guards: ["instance_exists(target) && instance_exists(owner)", "owner.is_deal_damage"] },
  "passive.onTurnCalc":   { event: "Other_16", inheritedPos: "start", guards: ["is_open"], preamble: ["ds_map_clear(data);"] },
  "passive.onLearn":      { event: "Other_18", inheritedPos: "start", guards: [] },
  "passive.onKill":       { event: "Other_19", inheritedPos: "start", guards: ["is_open"] },
  "passive.onPreAttack":  { event: "Other_20", inheritedPos: "none",  guards: ["is_open"] },
  "passive.onDamaged":    { event: "Other_22", inheritedPos: "start", guards: ["is_open"] },
  "passive.onDealDamage": { event: "Other_12", inheritedPos: "none",  guards: ["is_open"] },
  // Buff slots — verified via dispatch chain tracing (2026-04-11)
  "buff.onTick":          { event: "Other_10", inheritedPos: "end",   guards: [] },
  "buff.onDamageTaken":   { event: "Other_11", inheritedPos: "end",   guards: [] },
  "buff.onDealDamage":    { event: "Other_12", inheritedPos: "end",   guards: [] },
  "buff.onHitReceived":   { event: "Other_13", inheritedPos: "end",   guards: [] },
  "buff.onCallback":      { event: "Other_14", inheritedPos: "start", guards: [] },
  "buff.statRecalc":      { event: "Other_15", inheritedPos: "start", guards: [], withTarget: true },
  "buff.onPreAttack":     { event: "Other_20", inheritedPos: "none",  guards: [] },
  "buff.onKill":          { event: "Other_19", inheritedPos: "start", guards: [] },
  // Tile slots — c_tile_mark → o_mark_spell_damage (2026-04-12)
  "tile.onTick":          { event: "Other_10", inheritedPos: "none",  guards: [] },
  "tile.onHit":           { event: "Other_11", inheritedPos: "none",  guards: [] },
  "tile.onExpire":        { event: "Other_7",  inheritedPos: "none",  guards: [] },
  // Skill slots — active skill orchestrator (2026-04-12)
  "skill.formula":        { event: "Other_17", inheritedPos: "end",   guards: [] },
  "skill.onCast":         { event: "Other_10", inheritedPos: "none",  guards: [] },
  // Spell-derived slots resolved dynamically by entity kind — see resolveSpellSlot()
  // Birth slots — o_spellbirth hierarchy
  "birth.onSpawn":      { event: "Other_10", inheritedPos: "none",  guards: [] },
};

// ── Spell-derived kind event resolution ─────────────────────

/**
 * Each spell-derived kind maps spell.* slots to different GML events:
 *   shell/aoe:  onHit=Other_10, ext1=Other_11, ext2=Other_12
 *   impact:     onHit=Other_11, ext1=Other_10, ext2=Other_12
 *   target:     onHit=Alarm_0,  ext1=Other_10, ext2=Other_11
 */
const SPELL_KIND_EVENTS: Record<string, Record<string, string>> = {
  shell:  { "spell.onHit": "Other_10", "spell.ext1": "Other_11", "spell.ext2": "Other_12" },
  aoe:    { "spell.onHit": "Other_10", "spell.ext1": "Other_11", "spell.ext2": "Other_12" },
  impact: { "spell.onHit": "Other_11", "spell.ext1": "Other_10", "spell.ext2": "Other_12" },
  target: { "spell.onHit": "Alarm_0",  "spell.ext1": "Other_10", "spell.ext2": "Other_11" },
};

function resolveSlotConfig(slot: EventSlot, entity: DslEntity): SlotConfig {
  if (slot.startsWith("spell.")) {
    const events = SPELL_KIND_EVENTS[entity.kind];
    if (!events) throw new Error(`entity kind "${entity.kind}" does not support spell slots`);
    const event = events[slot];
    if (!event) throw new Error(`unknown spell slot "${slot}" for kind "${entity.kind}"`);
    return { event, inheritedPos: "none", guards: [] };
  }
  const config = SLOT_CONFIG[slot];
  if (!config) throw new Error(`unknown slot "${slot}"`);
  return config;
}

// ── Main entry ──────────────────────────────────────────────

/**
 * Compile a DslEntity into GML event files.
 * Returns { filename, code } pairs suitable for UTMT import.
 */
export function generateDsl(entity: DslEntity): GeneratedEvent[] {
  const results: GeneratedEvent[] = [];

  // Create_0: state variable initialization
  if (entity.state && entity.state.length > 0) {
    results.push({
      filename: `gml_Object_${entity.name}_Create_0.gml`,
      code: emitCreate0(entity.state),
    });
  }

  for (const handler of entity.handlers) {
    results.push(emitEvent(handler, entity));
  }

  return results;
}

// ── Create_0 emission ───────────────────────────────────────

function emitCreate0(vars: StateVar[]): string {
  const lines: string[] = ["event_inherited();"];
  for (const v of vars) {
    switch (v.type) {
      case "counter":
        lines.push(`${v.name} = ${v.initial};`);
        break;
      case "flag":
        lines.push(`${v.name} = ${v.initial ? "true" : "false"};`);
        break;
      case "ref":
        lines.push(`${v.name} = noone;`);
        break;
    }
  }
  return lines.join("\n");
}

// ── Event handler → GML file ────────────────────────────────

function emitEvent(handler: EventHandler, entity: DslEntity): GeneratedEvent {
  const config = resolveSlotConfig(handler.slot, entity);
  const stmts: GmlStmt[] = [];

  if (config.inheritedPos === "start") {
    stmts.push(g.call("event_inherited"));
  }

  // Build codegen context for this event
  const ctx: CodegenContext = {
    dataRef: config.withTarget ? "other.data" : "data",
    slot: handler.slot,
  };

  // Activate ref transform for withTarget context
  if (config.withTarget) {
    const stateVarNames = new Set((entity.state ?? []).map(s => s.name));
    ctx.refTransform = (path: string) => {
      if (path.startsWith("target.")) return path.slice(7);   // target.HP → HP
      if (path.startsWith("owner.")) return "other." + path;  // owner.X → other.owner.X
      if (stateVarNames.has(path)) return "other." + path;    // stage → other.stage
      return path;
    };
  }

  // Validate: explicit event_inherited block conflicts with auto inheritedPos
  const hasExplicitInherited = handler.blocks.some(
    (b) => b.type === "event_inherited" || b.type === "damage.resolve",
  );
  if (hasExplicitInherited && config.inheritedPos !== "none") {
    throw new Error(
      `slot "${handler.slot}" has inheritedPos="${config.inheritedPos}" but handler contains explicit event_inherited block. ` +
      `Set inheritedPos to "none" or remove the explicit block.`,
    );
  }

  const bodyStmts: GmlStmt[] = handler.blocks.flatMap(block => blockToAst(block, ctx));

  // buff.statRecalc: wrap body in with(target) { ... }
  let finalBody: GmlStmt[] = bodyStmts;
  if (config.withTarget) {
    finalBody = [g.with_(g.self("target"), g.block(bodyStmts))];
  }

  // Inject slot preamble (e.g. ds_map_clear for passive.onTurnCalc)
  if (config.preamble) {
    finalBody = [...config.preamble.map(l => g.raw(l)), ...finalBody];
  }

  // Apply guards (outermost first → nest inward)
  let wrapped = finalBody;
  for (let i = config.guards.length - 1; i >= 0; i--) {
    if (wrapped.length > 0) {
      wrapped = [g.if_(g.rawExpr(config.guards[i]), g.block(wrapped))];
    }
  }

  // Apply handler-level guards (spell infrastructure)
  if (handler.guards) {
    wrapped = applyHandlerGuardsAst(handler.guards, wrapped);
  }

  stmts.push(...wrapped);

  if (config.inheritedPos === "end") {
    stmts.push(g.call("event_inherited"));
  }

  // Print AST to string
  const code = printBlock(g.block(stmts)).trimEnd();

  return {
    filename: `gml_Object_${entity.name}_${config.event}.gml`,
    code,
  };
}

// ── Guard wrapping ──────────────────────────────────────────

/** Apply handler-level guards as AST early-exit nodes */
function applyHandlerGuardsAst(guards: HandlerGuard[], body: GmlStmt[]): GmlStmt[] {
  const earlyExits: GmlStmt[] = [];
  for (const guard of guards) {
    switch (guard) {
      case "instance":
        earlyExits.push(g.if_(
          g.or(g.unary("!", g.call("instance_exists", g.self("owner"))), g.unary("!", g.call("instance_exists", g.self("target")))),
          g.block([g.exit()]),
        ));
        break;
      case "playerExists":
        earlyExits.push(g.if_(g.unary("!", g.call("instance_exists", g.self("o_player"))), g.block([g.exit()])));
        break;
      case "ownerExists":
        earlyExits.push(g.if_(g.unary("!", g.call("instance_exists", g.self("owner"))), g.block([g.exit()])));
        break;
      case "notExecute":
        earlyExits.push(g.if_(g.self("is_execute"), g.block([g.exit()])));
        break;
      case "pointExists":
        earlyExits.push(g.if_(g.unary("!", g.call("instance_exists", g.self("point"))), g.block([g.exit()])));
        break;
    }
  }
  return [...earlyExits, ...body];
}


export function blockToAst(block: Block, ctx: CodegenContext = DEFAULT_CTX): GmlStmt[] {
  switch (block.type) {
    case "action":
      return actionToAst(block.action, ctx);

    case "if": {
      if (block.condition.pred === "nearby.enemyCount") {
        return emitNearbyCountIfAst(block, ctx);
      }
      const thenStmts = block.then.flatMap(b => blockToAst(b, ctx));
      const elseStmts = block.else?.flatMap(b => blockToAst(b, ctx));
      return [g.if_(
        conditionToAst(block.condition, ctx),
        g.block(thenStmts),
        elseStmts && elseStmts.length > 0 ? g.block(elseStmts) : undefined,
      )];
    }

    case "foreach_nearby": {
      let innerBody: GmlStmt[] = block.body.flatMap(b => blockToAst(b, ctx));
      if (block.filter) {
        innerBody = [g.if_(conditionToAst(block.filter, ctx), g.block(innerBody))];
      }
      return [g.with_(g.self("owner"), g.block([
        g.assign(g.local("_n"), g.call("instance_number", g.self("o_unit")), true),
        g.for_(
          g.assign(g.local("_i"), g.num(0), true),
          g.binary("<", g.self("_i"), g.self("_n")),
          g.block([g.postfix("++", g.self("_i"))]),
          g.block([
            g.assign(g.local("_inst"), g.call("instance_find", g.self("o_unit"), g.self("_i")), true),
            g.if_(
              g.binary("<=",
                g.call("point_distance", g.self("x"), g.self("y"), g.field(g.self("_inst"), "x"), g.field(g.self("_inst"), "y")),
                exprToAst(block.range, ctx)),
              g.block(innerBody),
            ),
          ]),
        ),
      ]))];
    }

    case "repeat": {
      const body = block.body.flatMap(b => blockToAst(b, ctx));
      return [{ t: "repeat", count: exprToAst(block.count, ctx), body: g.block(body) }];
    }

    case "damage.resolve":
    case "event_inherited": {
      const annotation = ctx.slot ? INHERITED_ANNOTATION[ctx.slot] : undefined;
      if (annotation) {
        return [g.raw(`event_inherited(); // ${annotation}`)];
      }
      return [g.call("event_inherited")];
    }

    case "guard.aoeZone": {
      const body = block.body.flatMap(b => blockToAst(b, ctx));
      return [g.if_(
        g.binary("!=", g.field(g.self("target"), "object_index"), g.self("o_skill_aoe_zone")),
        g.block(body),
      )];
    }

    case "charge.onTile":
      return emitChargeOnTileAst(block.config, ctx);

    case "foreach_enemy": {
      const body = block.body.flatMap(b => blockToAst(b, ctx));
      return [
        g.assign(g.local("_saved_target"), g.self("target"), true),
        g.assign(g.local("_target_array"), g.call("scr_enemy_count_player", exprToAst(block.range, ctx), g.bool(true), g.bool(false), g.bool(false), g.bool(false)), true),
        g.assign(g.local("_array_length"), g.call("array_length", g.self("_target_array")), true),
        g.for_(
          g.assign(g.local("_i"), g.num(0), true),
          g.binary("<", g.self("_i"), g.self("_array_length")),
          g.block([g.postfix("++", g.self("_i"))]),
          g.block([
            g.assign(g.self("target"), { t: "var", name: "_target_array", indices: [g.self("_i")] }),
            g.if_(
              g.call("instance_exists", g.self("target")),
              g.block(body),
            ),
          ]),
        ),
        g.assign(g.self("target"), g.self("_saved_target")),
      ];
    }

    case "foreach_object": {
      const body = block.body.flatMap(b => blockToAst(b, ctx));
      return [
        g.assign(g.local("_fo_owner"), g.self("owner"), true),
        g.with_(g.self(block.ref), g.block(body)),
      ];
    }

    case "spawn":
      return emitSpawnBlockAst(block.pattern, block.spellRef, block.inject, ctx);

    case "beam.pierce":
      return emitBeamPierceAst(block.perHit, block.endpoint, ctx);

    case "let": {
      if (block.value.t === "equip_ratio") {
        const invObj = block.value.slot === "main" ? "o_inv_right_hand" : "o_inv_left_hand";
        const bodyStmts = block.body.flatMap(b => blockToAst(b, ctx));
        return [
          g.assign(g.local(block.name), g.num(0), true),
          g.with_(g.self(invObj), g.block([
            g.with_(g.self("children"), g.block([
              g.if_(
                g.binary("==", g.self("type"), g.str(block.value.weaponType)),
                g.block([
                  g.assign(g.self(block.name), g.binary("/",
                    g.call("scr_inv_atr", g.str("Duration")),
                    g.call("scr_inv_atr", g.str("MaxDuration")))),
                ]),
              ),
            ])),
          ])),
          ...bodyStmts,
        ];
      }
      const bodyStmts = block.body.flatMap(b => blockToAst(b, ctx));
      return [
        g.assign(g.local(block.name), exprToAst(block.value, ctx), true),
        ...bodyStmts,
      ];
    }

    case "raw_gml":
      return block.code.split("\n").map(l => g.raw(l));
  }
}

// ── Nearby enemy count if (AST) ─────────────────────────────

function emitNearbyCountIfAst(block: Extract<Block, { type: "if" }>, ctx: CodegenContext): GmlStmt[] {
  const cond = block.condition as Extract<Condition, { pred: "nearby.enemyCount" }>;
  const thenBody = block.then.flatMap(b => blockToAst(b, ctx));
  return [g.with_(g.self("owner"), g.block([
    g.assign(g.local("_enemy_count"), g.num(0), true),
    g.if_(
      g.unary("!", g.call("is_player")),
      g.block([g.assign(g.self("_enemy_count"), g.call("scr_enemy_count_around", g.self("VSN")))]),
      g.block([g.assign(g.self("_enemy_count"), g.call("scr_enemy_count_player", g.self("VSN")))]),
    ),
    g.if_(
      g.binary(cond.op, g.self("_enemy_count"), exprToAst(cond.value, ctx)),
      g.block(thenBody),
    ),
  ]))];
}

// ── Spawn block (AST) ───────────────────────────────────────

function emitSpawnBlockAst(
  pattern: SpawnPattern,
  spellRef: string,
  inject: Record<string, Expr> | undefined,
  ctx: CodegenContext,
): GmlStmt[] {
  function injectStmts(): GmlStmt[] {
    if (!inject || Object.keys(inject).length === 0) return [];
    return Object.entries(inject).map(([key, expr]) => g.assign(g.self(key), exprToAst(expr, ctx)));
  }

  switch (pattern.type) {
    case "single": {
      return [g.with_(
        g.call("instance_create_depth", g.self("target_x"), g.self("target_y"), g.num(0), refPathToAst(spellRef)),
        g.block([
          g.assign(g.self("owner"), g.field(g.self("other"), "owner")),
          g.assign(g.self("damage"), g.field(g.self("other"), "damage")),
          g.assign(g.self("name"), g.field(g.self("other"), "name")),
          g.assign(g.self("is_crit"), g.field(g.self("other"), "is_crit")),
          ...injectStmts(),
        ]),
      )];
    }

    case "impact": {
      const pos = pattern.position ?? "self";
      const px = pos === "self" ? g.self("x") : g.field(g.self("target"), "x");
      const py = pos === "self" ? g.self("y") : g.field(g.self("target"), "y");
      return [
        g.call("scr_damage_init"),
        g.assign(g.local("_dmg"), g.self("damage"), true),
        g.assign(g.self("damage"), g.num(0)),
        g.if_(
          g.call("instance_exists", g.self("owner")),
          g.block([
            g.if_(
              g.unary("!", g.self("disable")),
              g.block([
                g.with_(
                  g.call("instance_create_depth", px, py, g.num(0), refPathToAst(spellRef)),
                  g.block([
                    g.assign(g.self("owner"), g.field(g.self("other"), "owner")),
                    g.assign(g.self("is_crit"), g.field(g.self("other"), "is_crit")),
                    g.assign(g.self("damage"), g.self("_dmg")),
                    g.assign(g.self("target"), g.field(g.self("other"), "target")),
                    g.assign(g.self("name"), g.field(g.self("other"), "name")),
                    ...injectStmts(),
                  ]),
                ),
              ]),
            ),
          ]),
        ),
      ];
    }

    case "grid": {
      const r = pattern.radius;
      const cx = pattern.center === "caster" ? g.field(g.self("owner"), "x") : g.field(g.self("point"), "x");
      const cy = pattern.center === "caster" ? g.field(g.self("owner"), "y") : g.field(g.self("point"), "y");

      // Build spawn body (inside the with)
      const spawnBody: GmlStmt[] = [
        g.assign(g.self("owner"), g.field(g.self("other"), "owner")),
        g.assign(g.self("damage"), g.field(g.self("other"), "damage")),
        g.assign(g.self("name"), g.field(g.self("other"), "name")),
        g.assign(g.self("is_crit"), g.field(g.self("other"), "is_crit")),
        ...injectStmts(),
      ];

      // center/edge branches
      const hasCenterBranch = (pattern.centerInject && Object.keys(pattern.centerInject).length > 0) || (pattern.centerBlocks && pattern.centerBlocks.length > 0);
      const hasEdgeBranch = (pattern.edgeInject && Object.keys(pattern.edgeInject).length > 0) || (pattern.edgeBlocks && pattern.edgeBlocks.length > 0);

      if (hasCenterBranch || hasEdgeBranch) {
        const isCenter = g.and(g.binary("==", g.self("_gi"), g.num(0)), g.binary("==", g.self("_gj"), g.num(0)));
        const isEdge = g.unary("!", { ...isCenter, group: true as const });

        const centerBody: GmlStmt[] = [];
        if (pattern.centerInject) {
          for (const [key, expr] of Object.entries(pattern.centerInject)) {
            centerBody.push(g.assign(g.self(key), exprToAst(expr, ctx)));
          }
        }
        if (pattern.centerBlocks) {
          centerBody.push(...pattern.centerBlocks.flatMap(b => blockToAst(b, ctx)));
        }

        const edgeBody: GmlStmt[] = [];
        if (pattern.edgeInject) {
          for (const [key, expr] of Object.entries(pattern.edgeInject)) {
            edgeBody.push(g.assign(g.self(key), exprToAst(expr, ctx)));
          }
        }
        if (pattern.edgeBlocks) {
          edgeBody.push(...pattern.edgeBlocks.flatMap(b => blockToAst(b, ctx)));
        }

        if (hasEdgeBranch && hasCenterBranch) {
          spawnBody.push(g.if_(isEdge, g.block(edgeBody), g.block(centerBody)));
        } else if (hasCenterBranch) {
          spawnBody.push(g.if_(isCenter, g.block(centerBody)));
        } else {
          spawnBody.push(g.if_(isEdge, g.block(edgeBody)));
        }
      }

      const spawnWith: GmlStmt = g.with_(
        g.call("instance_create_depth", g.self("_gx"), g.self("_gy"), g.num(0), refPathToAst(spellRef)),
        g.block(spawnBody),
      );

      // Wrap in filter if needed
      let innerBody: GmlStmt[];
      const gxDecl = g.assign(g.local("_gx"), g.binary("+", g.self("_cx"), { t: "binary", op: "*", lhs: g.num(26), rhs: g.self("_gj"), group: true }), true);
      const gyDecl = g.assign(g.local("_gy"), g.binary("+", g.self("_cy"), { t: "binary", op: "*", lhs: g.num(26), rhs: g.self("_gi"), group: true }), true);
      const skipCenter = pattern.skipCenter
        ? [g.if_(g.and(g.binary("==", g.self("_gi"), g.num(0)), g.binary("==", g.self("_gj"), g.num(0))), g.block([g.continue_()]))]
        : [];

      if (pattern.filter === "passable") {
        innerBody = [...skipCenter, gxDecl, gyDecl,
          g.if_(g.or(g.unary("!", g.call("scr_pat_prototype", g.self("_gx"), g.self("_gy"))), g.call("scr_tile_get_instance", g.self("_gx"), g.self("_gy"))),
            g.block([spawnWith]))];
      } else if (pattern.filter === "water") {
        innerBody = [...skipCenter, gxDecl, gyDecl,
          g.if_(g.call("scr_water_filter", g.self("_gx"), g.self("_gy"), g.self("_gx"), g.self("_gy")),
            g.block([spawnWith]))];
      } else if (pattern.filter === "passable_water") {
        innerBody = [...skipCenter, gxDecl, gyDecl,
          g.if_(g.and(
            g.call("scr_water_filter", g.self("_gx"), g.self("_gy"), g.self("_gx"), g.self("_gy")),
            g.or(g.unary("!", g.call("scr_pat_prototype", g.self("_gx"), g.self("_gy"))), g.call("scr_tile_get_instance", g.self("_gx"), g.self("_gy")))),
            g.block([spawnWith]))];
      } else {
        innerBody = [...skipCenter, gxDecl, gyDecl, spawnWith];
      }

      return [
        g.assign(g.local("_cx"), cx, true),
        g.assign(g.local("_cy"), cy, true),
        g.for_(
          g.assign(g.local("_gi"), g.unary("-", g.num(r)), true),
          g.binary("<=", g.self("_gi"), g.num(r)),
          g.block([g.compound("+", g.self("_gi"), g.num(1))]),
          g.block([
            g.for_(
              g.assign(g.local("_gj"), g.unary("-", g.num(r)), true),
              g.binary("<=", g.self("_gj"), g.num(r)),
              g.block([g.compound("+", g.self("_gj"), g.num(1))]),
              g.block(innerBody),
            ),
          ]),
        ),
      ];
    }

    case "multi_bolt": {
      return [
        g.assign(g.local("_bolt_count"), exprToAst(pattern.count, ctx), true),
        g.with_(
          g.call("instance_create_depth", g.self("target_x"), g.self("target_y"), g.num(0), refPathToAst(spellRef)),
          g.block([
            g.assign(g.self("owner"), g.field(g.self("other"), "owner")),
            g.assign(g.self("damage"), g.field(g.self("other"), "damage")),
            g.assign(g.self("name"), g.field(g.self("other"), "name")),
            g.assign(g.self("is_crit"), g.field(g.self("other"), "is_crit")),
            g.assign(g.self("count_of_bolts"), g.self("_bolt_count")),
            ...injectStmts(),
          ]),
        ),
      ];
    }
  }
}

// ── Beam pierce (AST) ──────────────────────────────────────

function emitBeamPierceAst(
  perHit: Block[],
  endpoint: Block[] | undefined,
  ctx: CodegenContext,
): GmlStmt[] {
  // Create child context with beam ref transform: target → _inst
  const beamCtx: CodegenContext = {
    ...ctx,
    refTransform: (path: string) => {
      if (path === "target") return "_inst";
      if (path.startsWith("target.")) return "_inst." + path.slice(7);
      return ctx.refTransform ? ctx.refTransform(path) : path;
    },
  };
  const hitBody = perHit.flatMap(b => blockToAst(b, beamCtx));

  return [g.if_(
    g.and(g.call("instance_exists", g.self("target")), g.call("instance_exists", g.self("owner"))),
    g.block([
      g.assign(g.local("_list"),
        g.call("scr_bresenhams_line_get_list",
          g.field(g.self("owner"), "x"), g.field(g.self("owner"), "y"),
          g.field(g.self("target"), "x"), g.field(g.self("target"), "y")), true),
      g.assign(g.local("_enemy_count"), g.num(0), true),
      g.assign(g.local("_enemy_array"), g.call("array_create", g.num(0)), true),
      g.assign(g.local("_size"), g.call("ds_list_size", g.self("_list")), true),
      g.for_(
        g.assign(g.local("_bi"), g.num(0), true),
        g.binary("<", g.self("_bi"), g.self("_size")),
        g.block([g.compound("+", g.self("_bi"), g.num(2))]),
        g.block([
          g.assign(g.local("_x"), g.binary("*", g.call("ds_list_find_value", g.self("_list"), g.self("_bi")), g.num(26)), true),
          g.assign(g.local("_y"), g.binary("*", g.call("ds_list_find_value", g.self("_list"), g.binary("+", g.self("_bi"), g.num(1))), g.num(26)), true),
          g.if_(
            g.or(g.call("__is_undefined", g.self("_x")), g.call("__is_undefined", g.self("_y"))),
            g.block([g.continue_()]),
          ),
          g.assign(g.local("_inst"), g.call("scr_tile_get_instance", g.self("_x"), g.self("_y"), g.num(0), g.num(0)), true),
          g.if_(
            g.call("instance_exists", g.self("_inst")),
            g.block([
              g.if_(
                g.and(g.binary("!=", g.self("_inst"), g.self("owner")), g.binary("!=", g.self("_inst"), g.self("id"))),
                g.block([
                  g.if_(
                    g.call("scr_can_be_broken", g.self("_inst")),
                    g.block([
                      g.assign(g.local("_inst_in_array"), g.bool(false), true),
                      g.for_(
                        g.assign(g.local("_bj"), g.num(0), true),
                        g.binary("<", g.self("_bj"), g.call("array_length", g.self("_enemy_array"))),
                        g.block([g.postfix("++", g.self("_bj"))]),
                        g.block([
                          g.if_(
                            g.binary("==", g.self("_inst"), { t: "var", name: "_enemy_array", indices: [g.self("_bj")] }),
                            g.block([
                              g.assign(g.self("_inst_in_array"), g.bool(true)),
                              g.break_(),
                            ]),
                          ),
                        ]),
                      ),
                      g.if_(g.unary("!", g.self("_inst_in_array")), g.block([
                        ...hitBody,
                        g.if_(
                          g.call("object_is_ancestor", g.field(g.self("_inst"), "object_index"), g.self("o_enemy")),
                          g.block([g.postfix("++", g.self("_enemy_count"))]),
                        ),
                        g.call("array_push", g.self("_enemy_array"), g.self("_inst")),
                      ])),
                    ]),
                  ),
                ]),
              ),
            ]),
          ),
        ]),
      ),
      g.call("__dsDebuggerListDestroy", g.self("_list")),
      ...(endpoint && endpoint.length > 0 ? endpoint.flatMap(b => blockToAst(b, ctx)) : []),
    ]),
  )];
}

// ── Charge on tile (AST) ────────────────────────────────────

function emitChargeOnTileAst(config: ChargeConfig, ctx: CodegenContext): GmlStmt[] {
  const safeKey = (key: string) => "_saved_" + key.toLowerCase();

  // Save stats
  const saveStmts: GmlStmt[] = config.statBoosts.map(boost =>
    g.assign(g.local(safeKey(boost.key)), g.self(boost.key), true));

  // Apply boosts
  const boostStmts: GmlStmt[] = config.statBoosts.map(boost =>
    boost.mode === "set"
      ? g.assign(g.self(boost.key), exprToAst(boost.value, ctx))
      : g.compound("+", g.self(boost.key), exprToAst(boost.value, ctx)));

  // Pre-attack blocks
  const preAttackStmts: GmlStmt[] = config.preAttack
    ? config.preAttack.flatMap(b => blockToAst(b, ctx))
    : [];

  // Restore stats
  const restoreStmts: GmlStmt[] = config.statBoosts.map(boost =>
    g.assign(g.self(boost.key), g.self(safeKey(boost.key))));

  return [
    // Guard
    g.if_(g.unary("!", g.call("instance_exists", g.self("owner"))), g.block([
      g.call("instance_destroy"),
      g.exit(),
    ])),
    // Tile scan
    g.assign(g.local("_target"), g.call("scr_tile_get_instance", g.self("x"), g.self("y"), g.num(0), g.num(0)), true),
    g.assign(g.local("hit"), g.num(0), true),
    g.assign(g.local("_stop"), g.bool(false), true),
    // Branch 1: Hit breakable target
    g.if_(
      g.and(
        g.self("_target"),
        g.call("instance_exists", g.self("_target")),
        g.binary("!=", g.self("_target"), g.self("owner")),
        g.call("scr_can_be_broken", g.self("_target")),
      ),
      g.block([
        g.assign(g.self("target"), g.self("_target")),
        g.with_(g.self("owner"), g.block([
          ...saveStmts,
          ...boostStmts,
          ...preAttackStmts,
          g.assign(g.self("hit"), g.call("scr_skill_attack")),
          g.call("scr_skill_set_animation", g.num(config.animations.hit), g.str("dash_attack")),
          ...restoreStmts,
        ])),
        // Non-unit target → fail effect
        g.if_(
          g.unary("!", g.call("object_is_ancestor", g.field(g.self("_target"), "object_index"), g.self("o_unit"))),
          g.block([g.with_(g.self("owner"), g.block([
            g.call("scr_effect_create", g.num(config.failEffect.ref), g.num(config.failEffect.duration), g.self("id"), g.self("id")),
            g.call("scr_skill_set_animation", g.num(config.animations.fail), g.str("dashfail")),
          ]))]),
        ),
        g.call("scr_skill_create_impact", g.field(g.self("_target"), "x"), g.field(g.self("_target"), "y")),
        ...(config.stopOnHit ? [g.assign(g.self("_stop"), g.bool(true))] : []),
      ]),
      // else if branch — needs chaining
      undefined,
    ),
    // Branch 2: Hit passable obstacle (raw because if/else-if chain is complex)
    g.raw(`else if (scr_pat_prototype(x, y, 0, 0) && _target != owner)`),
    g.raw("{"),
    g.raw("    _stop = true;"),
    g.raw("    with (owner)"),
    g.raw("    {"),
    g.raw(`        scr_effect_create(${config.failEffect.ref}, ${config.failEffect.duration}, id, id);`),
    g.raw(`        scr_skill_set_animation(${config.animations.fail}, "dashfail");`),
    g.raw("    }"),
    g.raw("}"),
    // Branch 3: Empty tile
    g.raw("else"),
    g.raw("{"),
    g.raw("    with (owner)"),
    g.raw("    {"),
    g.raw("        scr_change_coordinat(other.x, other.y);"),
    g.raw("    }"),
    g.raw("}"),
    // Cleanup
    g.if_(g.self("_stop"), g.block([
      g.with_(g.self("object_index"), g.block([
        g.assign(g.self("is_execute"), g.bool(true)),
        g.call("instance_destroy"),
      ])),
    ]),
    g.block([
      g.if_(
        g.binary("==", g.call("instance_number", g.self("object_index")), g.num(1)),
        g.block([g.with_(g.self("owner"), g.block([
          g.call("scr_skill_set_animation", g.num(config.animations.miss), g.str("dashmiss")),
        ]))]),
      ),
      g.call("instance_destroy"),
    ])),
  ];
}

export function conditionToAst(cond: Condition, ctx: CodegenContext = DEFAULT_CTX): GmlExpr {
  switch (cond.pred) {
    case "weapon.is":
      return g.call("scr_is_weapon_type_any_hand", g.str(cond.type));
    case "weapon.isRanged":
      return g.call("scr_is_ranged");
    case "weapon.isTwoHanded":
      return g.call("scr_is_two_handed");
    case "attack.result":
      return g.binary(cond.op, g.self("attack_result"), g.str(cond.value));
    case "target.state":
      return g.binary(cond.op, g.field(g.self("target"), "state"), g.str(cond.value));
    case "target.is":
      switch (cond.check) {
        case "unit":   return g.call("object_is_ancestor", g.field(g.self("target"), "object_index"), g.self("o_unit"));
        case "enemy":  return g.unary("!", g.call("is_player", g.self("target")));
        case "player": return g.call("is_player", g.self("target"));
      }
      break; // unreachable but satisfies TS
    case "nearby.enemyCount":
      return g.binary(cond.op, g.call("scr_enemy_count_player", g.self("VSN")), exprToAst(cond.value, ctx));
    case "distance.to": {
      const t = targetRefToAst(cond.target, ctx);
      return g.binary(cond.op,
        g.call("point_distance", g.self("x"), g.self("y"), g.field(t, "x"), g.field(t, "y")),
        exprToAst(cond.value, ctx));
    }
    case "hp.percent": {
      const t = targetRefToAst(cond.target ?? "owner", ctx);
      return g.binary(cond.op,
        g.field(t, "HP"),
        { t: "binary", op: "*", lhs: g.field(targetRefToAst(cond.target ?? "owner", ctx), "max_hp"), rhs: exprToAst(cond.value, ctx), group: true });
    }
    case "stat.compare": {
      const t = targetRefToAst(cond.target ?? "owner", ctx);
      return g.binary(cond.op, g.field(t, cond.key), exprToAst(cond.value, ctx));
    }
    case "chance":
      return g.call("scr_chance_value", exprToAst(cond.percent, ctx));
    case "has.buff":
      return g.call("scr_instance_exists_in_list",
        refPathToAst(cond.ref),
        g.field(targetRefToAst(cond.target ?? "owner", ctx), "buffs"));
    case "same.target":
      return g.binary("==", g.self("target"), g.self("_prev_target"));
    case "state.check":
      return g.binary(cond.op, g.self(cond.name), exprToAst(cond.value, ctx));
    case "shield.weight":
      return g.binary(cond.op, g.call("scr_shield_weight"), g.str(cond.value));
    case "water.filter": {
      if (cond.target) {
        const t = targetRefToAst(cond.target, ctx);
        return g.call("scr_water_filter", g.field(t, "x"), g.field(t, "y"), g.field(t, "x"), g.field(t, "y"));
      }
      return g.call("scr_water_filter", g.self("x"), g.self("y"), g.self("x"), g.self("y"));
    }
    case "expr":
      return exprToAst(cond.expr, ctx);
    case "and":
      if (cond.conditions.length === 1) return conditionToAst(cond.conditions[0], ctx);
      return g.and(...cond.conditions.map(c => ({ ...conditionToAst(c, ctx), group: true as const })));
    case "or":
      if (cond.conditions.length === 1) return conditionToAst(cond.conditions[0], ctx);
      return g.or(...cond.conditions.map(c => ({ ...conditionToAst(c, ctx), group: true as const })));
    case "not":
      return g.unary("!", { ...conditionToAst(cond.condition, ctx), group: true as const });
  }
}

// ── Action → GmlStmt[] AST nodes ────────────────────────────

export function actionToAst(action: Action, ctx: CodegenContext = DEFAULT_CTX): GmlStmt[] {
  switch (action.verb) {
    case "stat.formula":
      return [g.call("ds_map_replace", g.self(ctx.dataRef), g.str(action.key), exprToAst(action.value, ctx))];

    case "stat.temp": {
      const target = targetRefToAst(action.target ?? "owner", ctx);
      const args: GmlExpr[] = [
        g.self("object_index"), target, g.str(action.key),
        exprToAst(action.value, ctx), exprToAst(action.duration, ctx),
      ];
      if (action.stacks) args.push(exprToAst(action.stacks, ctx));
      return [g.call("scr_temp_effect_update", ...args)];
    }

    case "stat.boost": {
      const target = targetRefToAst(action.target ?? "owner", ctx);
      return [g.compound("+", g.field(target, action.key), exprToAst(action.value, ctx))];
    }

    case "stat.debuff": {
      const src = targetRefToAst(action.source ?? "self", ctx);
      const tgt = targetRefToAst(action.target ?? "target", ctx);
      const args: GmlExpr[] = [
        g.str(action.key), exprToAst(action.value, ctx), exprToAst(action.duration, ctx), src, tgt,
      ];
      if (action.stacks) args.push(exprToAst(action.stacks, ctx));
      return [g.call("scr_temp_incr_atr", ...args)];
    }

    case "effect.apply": {
      const target = targetRefToAst(action.target ?? "owner", ctx);
      const args: GmlExpr[] = [refPathToAst(action.ref), exprToAst(action.duration, ctx), target, g.self("owner")];
      if (action.stacks) args.push(exprToAst(action.stacks, ctx));
      if (action.overwrite != null) {
        if (!action.stacks) args.push(g.num(1));
        args.push(g.bool(true));  // _is_unique
        args.push(g.bool(action.overwrite));
      }
      return [g.call("scr_effect_create", ...args)];
    }

    case "effect.modify": {
      const target = targetRefToAst(action.target ?? "owner", ctx);
      return [
        g.assign(g.local("_buff"), g.call("scr_find_buff_in_list", refPathToAst(action.ref), g.field(target, "buffs")), true),
        g.if_(
          g.binary("!=", g.self("_buff"), g.self("noone")),
          g.block([g.assign(g.field(g.self("_buff"), action.field), exprToAst(action.value, ctx))]),
        ),
      ];
    }

    case "effect.update": {
      const target = targetRefToAst(action.target ?? "owner", ctx);
      const args: GmlExpr[] = [refPathToAst(action.ref), target];
      if (action.duration) args.push(exprToAst(action.duration, ctx));
      if (action.maxStacks) args.push(exprToAst(action.maxStacks, ctx));
      return [g.call("scr_effect_update", ...args)];
    }

    case "effect.remove": {
      const target = targetRefToAst(action.target ?? "owner", ctx);
      return [g.call("scr_effect_remove", refPathToAst(action.ref), target)];
    }

    case "effect.extend":
      return [g.call("scr_modifer_duration_change", exprToAst(action.turns, ctx))];

    case "heal.hp":
      return [g.call("scr_restore_hp", targetRefToAst(action.target ?? "owner", ctx), exprToAst(action.amount, ctx))];

    case "heal.mp": {
      const t = targetRefToAst(action.target ?? "owner", ctx);
      return [
        g.assign(g.local("_name"), g.call("scr_actionsLogGetName", g.self("id")), true),
        g.with_(t, g.block([
          g.call("scr_restore_mp", g.self("id"), exprToAst(action.amount, ctx), g.self("_name")),
        ])),
      ];
    }

    case "drain.mp": {
      const t = targetRefToAst(action.target ?? "target", ctx);
      return [
        g.assign(g.local("_name"), g.call("scr_actionsLogGetName", g.self("id")), true),
        g.with_(t, g.block([
          g.call("scr_restore_mp", g.self("id"), g.unary("-", { ...exprToAst(action.amount, ctx), group: true as const }), g.self("_name")),
        ])),
      ];
    }

    case "damage.init":
      return [g.call("scr_damage_init")];

    case "damage.calc":
      if (action.damageType) {
        return [g.assign(g.self(action.damageType + "_Damage"), exprToAst(action.amount, ctx))];
      }
      return [g.assign(g.self("damage"), exprToAst(action.amount, ctx))];

    case "damage.multiply":
      return [g.compound("*", g.self(action.damageType + "_Damage"), exprToAst(action.factor, ctx))];

    case "damage.deal": {
      const t = targetRefToAst(action.target ?? "target", ctx);
      const args: GmlExpr[] = [t];
      if (action.showLog != null || action.isAOE) {
        args.push(action.showLog === false ? g.bool(false) : g.bool(true));
        args.push(g.bool(true)); // doCalc
        args.push(g.str("NA"));
        args.push(action.isAOE ? g.bool(true) : g.bool(false));
      }
      return [g.call("scr_skill_damage", ...args)];
    }

    case "damage.bodypart": {
      const parts = action.parts.map((p: string) => g.str(p));
      return [g.assign(g.self("Bodypart_Target"), g.call("choose", ...parts))];
    }

    case "damage.pure": {
      const src = targetRefToAst(action.source, ctx);
      const tgt = targetRefToAst(action.target, ctx);
      const args: GmlExpr[] = [src, tgt, exprToAst(action.amount, ctx)];
      if (action.showLog === false) args.push(g.bool(false));
      return [g.call("scr_pure_damage", ...args)];
    }

    case "cooldown.category": {
      const turnsExpr = exprToAst(action.turns, ctx);
      const treeId = action.skillTreeId != null ? g.num(action.skillTreeId) : g.self("/* TODO: skill tree ID */");
      return [
        g.if_(
          g.call("is_player", g.self("owner")),
          g.block([g.call("scr_skill_category_change_KD", treeId, turnsExpr)]),
          g.block([g.call("scr_skill_category_change_KD_enemy", g.self("owner"), g.unary("-", turnsExpr), g.str(action.skill))]),
        ),
      ];
    }

    case "cooldown.reset":
      return [g.call("scr_cooldown_reset", g.str(action.skill))];

    case "cooldown.tick":
      return [g.call("scr_cooldown_tick", exprToAst(action.turns, ctx))];

    case "cooldown.reduceAll":
      return [g.call("scr_cooldown_reduce_all", ...(action.turns ? [exprToAst(action.turns, ctx)] : []))];

    case "block.restore":
      return [g.call("scr_block_restore")];

    case "cooldown.randomReduce": {
      const skillList = action.skills.map(s => refPathToAst(s));
      return [
        g.assign(g.local("_skill_array"), { t: "array_init", elements: skillList }, true),
        g.assign(g.local("_array_length"), g.call("array_length", g.self("_skill_array")), true),
        g.assign(g.self("_skill_array"), g.call("array_shuffle", g.self("_skill_array"))),
        g.assign(g.local("_is_change_kd"), g.bool(false), true),
        g.for_(
          g.assign(g.local("i"), g.num(0), true),
          g.binary("<", g.self("i"), g.self("_array_length")),
          g.block([g.postfix("++", g.self("i"))]),
          g.block([
            g.with_(
              { t: "var", name: "_skill_array", indices: [g.self("i")] },
              g.block([
                g.assign(g.local("_kd"), g.call("scr_get_value_Dmap", g.self("skill"), g.str("KD")), true),
                g.if_(
                  g.binary(">", g.self("_kd"), g.num(0)),
                  g.block([
                    g.call("scr_map_kd_decrease"),
                    g.with_(g.self("owner_skill"), g.block([g.call("scr_map_kd_decrease")])),
                    g.assign(g.self("_is_change_kd"), g.bool(true)),
                    g.break_(),
                  ]),
                ),
              ]),
            ),
            g.if_(
              g.self("_is_change_kd"),
              g.block([g.break_()]),
            ),
          ]),
        ),
      ];
    }

    case "tile.create": {
      const stmts: GmlStmt[] = [
        g.assign(g.self("owner"), g.field(g.self("other"), "owner")),
      ];
      if (action.durationScale) {
        stmts.push(g.assign(g.self("duration"), g.call("scr_skill_get_duration", g.self("duration"), g.self("owner"))));
      }
      if (action.props) {
        for (const [key, expr] of Object.entries(action.props)) {
          stmts.push(g.assign(g.self(key), exprToAst(expr, ctx)));
        }
      }
      return [
        g.with_(
          g.call("instance_create_depth", g.self("x"), g.self("y"), g.num(0), refPathToAst(action.ref)),
          g.block(stmts),
        ),
      ];
    }

    case "tile.fire": {
      const t = action.target ? targetRefToAst(action.target, ctx) : undefined;
      const xRef = t ? g.field(t, "x") : g.self("x");
      const yRef = t ? g.field(t, "y") : g.self("y");
      return [g.call("scr_create_fire_on_tile", xRef, yRef, g.self("owner"))];
    }

    case "psy.change":
      return [g.call("scr_psy_change", exprToAst(action.amount, ctx))];

    case "self.destroy":
      return [g.call("instance_destroy")];

    case "knockback": {
      const src = targetRefToAst(action.source ?? "owner", ctx);
      const tgt = targetRefToAst(action.target ?? "target", ctx);
      const args: GmlExpr[] = [src, tgt];
      if (action.distance) args.push(exprToAst(action.distance, ctx));
      if (action.reverse) {
        if (!action.distance) args.push(g.num(1));
        args.push(g.bool(true));
      }
      return [g.call("scr_cast_knockback", ...args)];
    }

    case "weapon.attack": {
      const attackArgs = action.type ? [g.str(action.type)] : [];
      return [
        g.with_(g.self("owner"), g.block([
          g.assign(g.self("hit"), g.call("scr_skill_attack", ...attackArgs)),
        ])),
      ];
    }

    case "impact.create": {
      const t = targetRefToAst(action.target ?? "target", ctx);
      return [g.call("scr_skill_create_impact", g.field(t, "x"), g.field(t, "y"))];
    }

    case "passive.dispatch": {
      const caller = targetRefToAst(action.caller ?? "self", ctx);
      const args: GmlExpr[] = [refPathToAst(action.ref), caller];
      if (action.target) args.push(targetRefToAst(action.target, ctx));
      if (action.isCrit != null) {
        if (!action.target) args.push(g.num(-4));
        args.push(g.bool(action.isCrit));
      }
      if (action.attackResult != null) {
        if (!action.target) args.push(g.num(-4));
        if (action.isCrit == null) args.push(g.bool(false));
        args.push(g.str(action.attackResult));
      }
      if (action.damage) {
        if (!action.target) args.push(g.num(-4));
        if (action.isCrit == null) args.push(g.bool(false));
        if (action.attackResult == null) args.push(g.str(""));
        args.push(exprToAst(action.damage, ctx));
      }
      return [g.call("scr_skill_call_passive", ...args)];
    }

    case "buff.invoke": {
      const target = action.target ? targetRefToAst(action.target, ctx) : g.self("owner");
      return [g.call("scr_skill_call_buff", refPathToAst(action.ref), target)];
    }

    case "effect.consume": {
      const target = targetRefToAst(action.target ?? "target", ctx);
      return [
        g.assign(g.local("_consume_buff"),
          g.call("scr_instance_exists_in_list", refPathToAst(action.ref), g.field(target, "buffs")), true),
        g.assign(g.local(action.saveTo), g.num(0), true),
        g.if_(
          g.call("instance_exists", g.self("_consume_buff")),
          g.block([
            g.assign(g.self(action.saveTo), g.field(g.self("_consume_buff"), "duration")),
            g.call("instance_destroy", g.self("_consume_buff")),
          ]),
        ),
      ];
    }

    case "effect.chance": {
      const target = targetRefToAst(action.target ?? "target", ctx);
      const source = targetRefToAst(action.source ?? "owner", ctx);
      return [
        g.if_(
          g.call("scr_chance_value", exprToAst(action.chance, ctx)),
          g.block([
            g.call("scr_effect_create", refPathToAst(action.ref), exprToAst(action.duration, ctx), target, source),
          ]),
        ),
      ];
    }

    case "state.set":
      return [g.assign(g.self(action.name), exprToAst(action.value, ctx))];

    case "state.increment":
      if (action.max) {
        return [g.assign(g.self(action.name), g.call("min", g.binary("+", g.self(action.name), g.num(1)), exprToAst(action.max, ctx)))];
      }
      return [g.postfix("++", g.self(action.name))];

    case "state.decrement":
      if (action.min != null) {
        return [g.assign(g.self(action.name), g.call("max", g.binary("-", g.self(action.name), g.num(1)), g.num(action.min)))];
      }
      return [g.postfix("--", g.self(action.name))];

    case "turn.advance": {
      const countRef = action.countRef ?? "object_index";
      return [
        g.assign(g.local("_adv_count"), g.num(0), true),
        g.with_(g.self(countRef), g.block([
          g.if_(
            g.binary("==", g.self("main_owner"), g.field(g.self("other"), "main_owner")),
            g.block([g.postfix("++", g.self("_adv_count"))]),
          ),
        ])),
        g.if_(
          g.and(g.binary("==", g.self("_adv_count"), g.num(1)), g.call("is_player", g.self("owner"))),
          g.block([g.call("scr_allturn")]),
        ),
      ];
    }

    case "animation":
      return [
        g.with_(g.self("owner"), g.block([
          g.call("scr_guiAnimation_ext", g.self("x"), g.self("y"), refPathToAst(action.sprite), g.num(1), g.num(1)),
        ])),
      ];

    case "sound":
      if (action.scope) {
        const scopeRef = targetRefToAst(action.scope, ctx);
        return [
          g.with_(scopeRef, g.block([
            g.call("scr_audio_play_at", refPathToAst(action.asset)),
          ])),
        ];
      }
      return [g.call("scr_audio_play_at", refPathToAst(action.asset))];

    case "target.fromTile":
      return [g.assign(g.self("target"), g.call("scr_tile_get_instance", g.self("xx"), g.self("yy"), g.num(0), g.num(0)))];

    case "log":
      return [g.call("scr_actionsLogUpdate", exprToAst(action.name, ctx))];

    case "spell.trigger":
      return [g.call("event_user", g.num(action.event))];

    case "dispatch.handler": {
      const body: GmlStmt[] = [];
      if (action.passTarget !== false) {
        body.push(g.assign(g.self("target"), g.field(g.self("other"), "target")));
      }
      body.push(g.call("event_user", g.num(action.event)));
      return [g.with_(refPathToAst(action.ref), g.block(body))];
    }

    case "raw_gml":
      return action.code.split("\n").map(l => g.raw(l));
  }
}
