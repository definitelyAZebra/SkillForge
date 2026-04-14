/**
 * Zod v4 schemas for runtime validation of DSL entities.
 *
 * Mirrors the TypeScript types in dsl.ts.
 * Used to validate user-provided entity definitions at runtime.
 */

import { z } from "zod/v4";

// ── Expr (recursive, reused from validate.ts pattern) ──────

const BinOp = z.enum(["+", "-", "*", "/", "==", "!=", "<", ">", "<=", ">=", "&&", "||"]);
const UnOp = z.enum(["-", "!"]);

const NearbyFilterSchema = z.union([
  z.object({ kind: z.literal("has_buff"), ref: z.string() }),
  z.object({ kind: z.literal("is_enemy") }),
  z.object({ kind: z.literal("all") }),
]);

const ExprSchema: z.ZodType<any> = z.union([
  z.object({ t: z.literal("lit"), v: z.union([z.number(), z.string(), z.boolean()]) }),
  z.object({ t: z.literal("ref"), path: z.string() }),
  z.object({ t: z.literal("binop"), op: BinOp, l: z.lazy(() => ExprSchema), r: z.lazy(() => ExprSchema) }),
  z.object({ t: z.literal("unop"), op: UnOp, e: z.lazy(() => ExprSchema) }),
  z.object({ t: z.literal("call"), fn: z.string(), args: z.array(z.lazy(() => ExprSchema)) }),
  z.object({ t: z.literal("cond"), test: z.lazy(() => ExprSchema), then: z.lazy(() => ExprSchema), else: z.lazy(() => ExprSchema) }),
  z.object({ t: z.literal("nearby_count"), range: z.lazy(() => ExprSchema), filter: NearbyFilterSchema.optional() }),
  z.object({ t: z.literal("buff_count"), ref: z.string(), target: z.string().optional() }),
  z.object({ t: z.literal("equip_ratio"), slot: z.enum(["main", "off"]), weaponType: z.string() }),
]);

// ── TargetRef ──────────────────────────────────────────────

const TargetRefSchema = z.enum(["owner", "target", "self", "point"]);

// ── CompareOp ──────────────────────────────────────────────

const CompareOpSchema = z.enum(["==", "!=", "<", ">", "<=", ">="]);

// ── WeaponType ─────────────────────────────────────────────

const WeaponTypeSchema = z.enum([
  "sword", "mace", "axe", "dagger", "spear", "shield",
  "2hsword", "2hmace", "2haxe", "2hStaff",
  "bow", "crossbow",
]);

// ── Condition (recursive) ──────────────────────────────────

const ConditionSchema: z.ZodType<any> = z.union([
  z.object({ pred: z.literal("weapon.is"), type: WeaponTypeSchema }),
  z.object({ pred: z.literal("weapon.isRanged") }),
  z.object({ pred: z.literal("weapon.isTwoHanded") }),
  z.object({ pred: z.literal("attack.result"), op: CompareOpSchema, value: z.string() }),
  z.object({ pred: z.literal("target.state"), op: CompareOpSchema, value: z.string() }),
  z.object({ pred: z.literal("target.is"), check: z.enum(["unit", "enemy", "player"]) }),
  z.object({ pred: z.literal("nearby.enemyCount"), op: CompareOpSchema, value: ExprSchema }),
  z.object({ pred: z.literal("distance.to"), target: TargetRefSchema, op: CompareOpSchema, value: ExprSchema }),
  z.object({ pred: z.literal("hp.percent"), target: TargetRefSchema.optional(), op: CompareOpSchema, value: ExprSchema }),
  z.object({ pred: z.literal("stat.compare"), key: z.string(), target: TargetRefSchema.optional(), op: CompareOpSchema, value: ExprSchema }),
  z.object({ pred: z.literal("chance"), percent: ExprSchema }),
  z.object({ pred: z.literal("has.buff"), ref: z.string(), target: TargetRefSchema.optional() }),
  z.object({ pred: z.literal("same.target") }),
  z.object({ pred: z.literal("state.check"), name: z.string(), op: CompareOpSchema, value: ExprSchema }),
  z.object({ pred: z.literal("shield.weight"), op: CompareOpSchema, value: z.string() }),
  z.object({ pred: z.literal("water.filter"), target: TargetRefSchema.optional() }),
  z.object({ pred: z.literal("expr"), expr: ExprSchema }),
  z.object({ pred: z.literal("and"), conditions: z.array(z.lazy(() => ConditionSchema)) }),
  z.object({ pred: z.literal("or"), conditions: z.array(z.lazy(() => ConditionSchema)) }),
  z.object({ pred: z.literal("not"), condition: z.lazy(() => ConditionSchema) }),
]);

// ── Action (36 verbs) ──────────────────────────────────────

const ActionSchema = z.union([
  z.object({ verb: z.literal("stat.temp"), key: z.string(), value: ExprSchema, duration: ExprSchema, stacks: ExprSchema.optional(), target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("stat.formula"), key: z.string(), value: ExprSchema }),
  z.object({ verb: z.literal("stat.boost"), key: z.string(), value: ExprSchema, target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("stat.debuff"), key: z.string(), value: ExprSchema, duration: ExprSchema, source: TargetRefSchema.optional(), target: TargetRefSchema.optional(), stacks: ExprSchema.optional() }),
  z.object({ verb: z.literal("effect.apply"), ref: z.string(), duration: ExprSchema, target: TargetRefSchema.optional(), stacks: ExprSchema.optional(), overwrite: z.boolean().optional() }),
  z.object({ verb: z.literal("effect.modify"), ref: z.string(), field: z.enum(["duration", "stacks"]), value: ExprSchema, target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("effect.update"), ref: z.string(), target: TargetRefSchema.optional(), duration: ExprSchema.optional(), maxStacks: ExprSchema.optional() }),
  z.object({ verb: z.literal("effect.remove"), ref: z.string(), target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("effect.extend"), turns: ExprSchema }),
  z.object({ verb: z.literal("heal.hp"), amount: ExprSchema, target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("heal.mp"), amount: ExprSchema, target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("drain.mp"), amount: ExprSchema, target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("damage.init") }),
  z.object({ verb: z.literal("damage.calc"), damageType: z.string().optional(), amount: ExprSchema, target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("damage.deal"), target: TargetRefSchema.optional(), showLog: z.boolean().optional(), isAOE: z.boolean().optional() }),
  z.object({ verb: z.literal("damage.pure"), source: TargetRefSchema, target: TargetRefSchema, amount: ExprSchema, showLog: z.boolean().optional() }),
  z.object({ verb: z.literal("cooldown.category"), skill: z.string(), turns: ExprSchema, skillTreeId: z.number().optional() }),
  z.object({ verb: z.literal("cooldown.reset"), skill: z.string() }),
  z.object({ verb: z.literal("cooldown.tick"), turns: ExprSchema }),
  z.object({ verb: z.literal("cooldown.reduceAll"), turns: ExprSchema.optional() }),
  z.object({ verb: z.literal("knockback"), source: TargetRefSchema.optional(), target: TargetRefSchema.optional(), distance: ExprSchema.optional(), reverse: z.boolean().optional() }),
  z.object({ verb: z.literal("weapon.attack"), type: z.string().optional() }),
  z.object({ verb: z.literal("impact.create"), target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("passive.dispatch"), ref: z.string(), caller: TargetRefSchema.optional(), target: TargetRefSchema.optional(), isCrit: z.boolean().optional(), attackResult: z.string().optional(), damage: ExprSchema.optional() }),
  z.object({ verb: z.literal("buff.invoke"), ref: z.string(), target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("effect.consume"), ref: z.string(), target: TargetRefSchema.optional(), saveTo: z.string() }),
  z.object({ verb: z.literal("effect.chance"), ref: z.string(), chance: ExprSchema, duration: ExprSchema, target: TargetRefSchema.optional(), source: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("block.restore") }),
  z.object({ verb: z.literal("cooldown.randomReduce"), skills: z.array(z.string()) }),
  z.object({ verb: z.literal("tile.create"), ref: z.string(), props: z.record(z.string(), ExprSchema).optional(), durationScale: z.boolean().optional() }),
  z.object({ verb: z.literal("tile.fire"), target: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("turn.advance"), countRef: z.string().optional() }),

  z.object({ verb: z.literal("psy.change"), amount: ExprSchema }),
  z.object({ verb: z.literal("self.destroy") }),
  z.object({ verb: z.literal("state.set"), name: z.string(), value: ExprSchema }),
  z.object({ verb: z.literal("state.increment"), name: z.string(), max: ExprSchema.optional() }),
  z.object({ verb: z.literal("state.decrement"), name: z.string(), min: z.number().optional() }),
  z.object({ verb: z.literal("animation"), sprite: z.string() }),
  z.object({ verb: z.literal("sound"), asset: z.string(), scope: TargetRefSchema.optional() }),
  z.object({ verb: z.literal("target.fromTile") }),
  z.object({ verb: z.literal("log"), name: ExprSchema }),
  z.object({ verb: z.literal("spell.trigger"), event: z.number() }),
  z.object({ verb: z.literal("raw_gml"), code: z.string() }),
]);

// Forward declare BlockSchema for recursive use in SpawnPattern/ChargeConfig
const BlockSchema: z.ZodType<any> = z.lazy(() => _BlockSchema);

// ── SpawnPattern ──────────────────────────────────────────

const SpawnPatternSchema = z.union([
  z.object({ type: z.literal("single") }),
  z.object({ type: z.literal("impact"), position: z.enum(["self", "target"]).optional() }),
  z.object({
    type: z.literal("grid"),
    radius: z.number(),
    center: z.enum(["caster", "target"]),
    skipCenter: z.boolean().optional(),
    filter: z.enum(["passable", "water", "passable_water"]).optional(),
    centerInject: z.record(z.string(), ExprSchema).optional(),
    edgeInject: z.record(z.string(), ExprSchema).optional(),
    centerBlocks: z.array(BlockSchema).optional(),
    edgeBlocks: z.array(BlockSchema).optional(),
  }),
  z.object({ type: z.literal("multi_bolt"), count: ExprSchema }),
]);

// ── ChargeConfig ───────────────────────────────────────────

const ChargeStatBoostSchema = z.object({
  key: z.string(),
  value: ExprSchema,
  mode: z.enum(["add", "set"]),
});

// Forward declare BlockSchema moved above SpawnPatternSchema

const ChargeConfigSchema = z.object({
  statBoosts: z.array(ChargeStatBoostSchema),
  preAttack: z.array(BlockSchema).optional(),
  animations: z.object({ hit: z.number(), fail: z.number(), miss: z.number() }),
  stopOnHit: z.boolean(),
  failEffect: z.object({ ref: z.number(), duration: z.number() }),
});

// ── Block (recursive) ──────────────────────────────────────

const _BlockSchema = z.union([
  z.object({ type: z.literal("action"), action: ActionSchema }),
  z.object({ type: z.literal("if"), condition: ConditionSchema, then: z.array(BlockSchema), else: z.array(BlockSchema).optional() }),
  z.object({ type: z.literal("foreach_nearby"), range: ExprSchema, filter: ConditionSchema.optional(), body: z.array(BlockSchema) }),
  z.object({ type: z.literal("foreach_enemy"), range: ExprSchema, body: z.array(BlockSchema) }),
  z.object({ type: z.literal("repeat"), count: ExprSchema, body: z.array(BlockSchema) }),
  z.object({ type: z.literal("damage.resolve") }),
  z.object({ type: z.literal("guard.aoeZone"), body: z.array(BlockSchema) }),
  z.object({ type: z.literal("charge.onTile"), config: ChargeConfigSchema }),
  z.object({ type: z.literal("foreach_object"), ref: z.string(), body: z.array(BlockSchema) }),
  z.object({ type: z.literal("let"), name: z.string(), value: ExprSchema, body: z.array(BlockSchema) }),
  z.object({ type: z.literal("spawn"), pattern: SpawnPatternSchema, spellRef: z.string(), inject: z.record(z.string(), ExprSchema).optional() }),
  z.object({ type: z.literal("beam.pierce"), perHit: z.array(BlockSchema), endpoint: z.array(BlockSchema).optional() }),
  z.object({ type: z.literal("event_inherited") }),
  z.object({ type: z.literal("raw_gml"), code: z.string() }),
]);

// ── StateVar ───────────────────────────────────────────────

const StateVarSchema = z.union([
  z.object({ type: z.literal("counter"), name: z.string(), initial: z.number() }),
  z.object({ type: z.literal("flag"), name: z.string(), initial: z.boolean() }),
  z.object({ type: z.literal("ref"), name: z.string() }),
]);

// ── EventSlot ──────────────────────────────────────────────

const EventSlotSchema = z.enum([
  "buff.onTick", "buff.onDamageTaken", "buff.onDealDamage",
  "buff.onHitReceived", "buff.onCallback", "buff.statRecalc",
  "buff.onPreAttack", "buff.onKill",
  "passive.onCast", "passive.onDefend", "passive.onAttack",
  "passive.onTurnCalc", "passive.formula", "passive.onLearn",
  "passive.onKill", "passive.onPreAttack", "passive.onDamaged",
  "passive.onDealDamage",
  "spell.onHit", "spell.ext1", "spell.ext2",
  "birth.onSpawn",
  "tile.onTick", "tile.onHit", "tile.onExpire",
  "skill.formula", "skill.onCast",
]);

// ── HandlerGuard ───────────────────────────────────────────

const HandlerGuardSchema = z.enum(["instance", "ownerExists", "playerExists", "notExecute", "pointExists"]);

// ── EventHandler ───────────────────────────────────────────

const EventHandlerSchema = z.object({
  slot: EventSlotSchema,
  guards: z.array(HandlerGuardSchema).optional(),
  blocks: z.array(BlockSchema),
});

// ── DslEntity ──────────────────────────────────────────────

export const DslEntitySchema = z.object({
  kind: z.enum(["buff", "passive", "shell", "aoe", "impact", "birth", "target", "tile", "skill"]),
  name: z.string(),
  displayName: z.string().optional(),
  state: z.array(StateVarSchema).optional(),
  handlers: z.array(EventHandlerSchema),
});

// ── Re-exports for testing ─────────────────────────────────

export {
  ExprSchema as DslExprSchema,
  ActionSchema as DslActionSchema,
  ConditionSchema as DslConditionSchema,
  BlockSchema as DslBlockSchema,
  EventHandlerSchema as DslEventHandlerSchema,
  ChargeConfigSchema as DslChargeConfigSchema,
};
