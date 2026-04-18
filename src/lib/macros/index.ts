/**
 * AST Macros — plain TS functions that produce GML AST subtrees.
 *
 * Each macro is a pure function: (params) → GmlStmt[]
 * The output is a valid GML handler body that can be:
 *   - Compared structurally against datamine AST (correctness)
 *   - Fed through astToGraph() to measure compression ratio
 *   - Printed via printBlock() to emit GML source
 */

import type {
  GmlStmt,
  GmlExpr,
  GmlBlock,
  GmlCall,
  GmlIf,
  GmlAssign,
  GmlWith,
  GmlCompound,
  GmlPostfix,
  GmlUnary,
  GmlExit,
  GmlMacro,
  GmlShortCircuit,
  GmlFor,
  GmlVarDecl,
  GmlArrayInit,
  GmlBreak,
} from "../codegen/gml-ast";

// ─── AST builder helpers ───────────────────────────────────────

export const num = (value: number): GmlExpr => ({ t: "num", value });
export const str = (value: string): GmlExpr => ({ t: "str", value });
export const bool = (value: boolean): GmlExpr => ({ t: "bool", value });
export const v = (name: string): GmlExpr => ({ t: "var", name });

/** `target.field`  */
export const dot = (target: GmlExpr, field: string): GmlExpr => ({
  t: "var",
  name: field,
  left: target,
});

/** `global.field` — uses `scope: "global"` to match decompiler AST */
export const gv = (field: string): GmlExpr => ({
  t: "var",
  name: field,
  scope: "global",
});

/** `owner.FIELD` shorthand */
export const ow = (field: string): GmlExpr => dot(v("owner"), field);

/** Function reference (e.g. `scr_line_filter`) */
export const fnRef = (name: string): GmlExpr =>
  ({ t: "fn_ref", name });

export const call = (fn: string, ...args: GmlExpr[]): GmlCall => ({
  t: "call",
  fn,
  args,
});

export const assign = (
  lhs: GmlExpr,
  rhs: GmlExpr,
  local?: true,
): GmlAssign => ({
  t: "assign",
  lhs,
  rhs,
  ...(local ? { local: true } : {}),
});

export const block = (...children: GmlStmt[]): GmlBlock => ({
  t: "block",
  children,
});

export const ifStmt = (
  cond: GmlExpr,
  then: GmlBlock,
  elseBlock?: GmlBlock,
): GmlIf => ({
  t: "if",
  cond,
  then,
  ...(elseBlock ? { else: elseBlock } : {}),
});

/** `a op b` with optional grouping */
export const bin = (
  op: string,
  lhs: GmlExpr,
  rhs: GmlExpr,
  group?: true,
): GmlExpr => ({
  t: "binary",
  op: op as any,
  lhs,
  rhs,
  ...(group ? { group: true } : {}),
});

/** `with (target) { ...body }` */
export const withStmt = (target: GmlExpr, ...children: GmlStmt[]): GmlWith => ({
  t: "with",
  target,
  body: block(...children),
});

/** `lhs op= rhs` (compound assignment) */
export const compound = (
  op: "+" | "-" | "*" | "/" | "%" | "&" | "|" | "^",
  lhs: GmlExpr,
  rhs: GmlExpr,
): GmlCompound => ({ t: "compound", op, lhs, rhs });

/** `target++` / `target--` */
export const postfix = (
  op: "++" | "--",
  target: GmlExpr,
): GmlPostfix => ({ t: "postfix", op, target });

/** `!expr` / `-expr` / `~expr` */
export const unary = (op: "-" | "!" | "~", value: GmlExpr): GmlUnary => ({
  t: "unary",
  op,
  value,
});

/** `exit` statement */
export const exitStmt: GmlExit = { t: "exit" };

/** GML macro constant (e.g. `ev_create`, `o_player`) */
export const gmlMacro = (name: string): GmlMacro => ({ t: "macro", name });

/** Local variable: `{ t: "var", name, scope: "local" }` */
export const lv = (name: string): GmlExpr => ({ t: "var", name, scope: "local" });

/** Local var assignment: `var _x = rhs` */
export const localAssign = (name: string, rhs: GmlExpr): GmlAssign =>
  assign({ t: "var", name: `_${name}`, scope: "local" } as GmlExpr, rhs, true);

/** `cond1 && cond2 && ...` or `cond1 || cond2 || ...` */
export const shortCircuit = (
  op: "&&" | "||",
  ...conditions: GmlExpr[]
): GmlShortCircuit => ({ t: "short_circuit", op, conditions });

/** `other.field` — scope-based access */
export const otherVar = (name: string): GmlExpr => ({
  t: "var",
  name,
  scope: "other",
});

/** for loop */
export const forLoop = (
  init: GmlStmt | undefined,
  cond: GmlExpr | undefined,
  step: GmlBlock | undefined,
  ...bodyChildren: GmlStmt[]
): GmlFor => ({
  t: "for",
  ...(init ? { init } : {}),
  ...(cond ? { cond } : {}),
  ...(step ? { step } : {}),
  body: block(...bodyChildren),
});

/** Array subscript access: `arr[idx]` */
export const idx = (arr: GmlExpr, ...indices: GmlExpr[]): GmlExpr => ({
  ...(arr as any),
  indices,
});

/** `var name1, name2, ...` declaration without assignment */
export const varDecl = (...names: string[]): GmlVarDecl => ({
  t: "var_decl",
  names,
});

/** `[e1, e2, ...]` array literal */
export const arrayInit = (...elements: GmlExpr[]): GmlArrayInit => ({
  t: "array_init",
  elements,
});

/** `break` statement */
export const breakStmt: GmlBreak = { t: "break" };

/** Variable with arbitrary scope (e.g. `o_pass_skill_dual_wielding_training.is_open`) */
export const scopedVar = (name: string, scope: string): GmlExpr => ({
  t: "var",
  name,
  scope,
});

// ─── Macro: formulaBlock (Other_17 cast handler) ──────────────
//
// Pattern:
//   if (instance_exists(owner)) {
//       ds_map_replace(data, "Key1", formula1);
//       ds_map_replace(data, "Key2", formula2);
//       ...
//   }
//   event_inherited();

export interface FormulaEntry {
  key: GmlExpr;
  formula: GmlExpr;
}

/**
 * Generates the standard Other_17 formula handler:
 * ```gml
 * if (instance_exists(owner)) {
 *     ds_map_replace(data, "Key", formula);
 *     ...
 * }
 * event_inherited();
 * ```
 */
export function formulaBlock(entries: FormulaEntry[]): GmlStmt[] {
  const replaces: GmlStmt[] = entries.map((e) =>
    call("ds_map_replace", v("data"), e.key, e.formula),
  );

  return [
    ifStmt(call("instance_exists", v("owner")), block(...replaces)),
    call("event_inherited"),
  ];
}

// ─── Macro: skillCreate (active skill Create_0) ───────────────
//
// New pattern (inline scr_skill_atr):
//   event_inherited();
//   startcast_sprite_tag = "...";
//   skill = "...";
//   info = ds_list_find_value(global.skill_info_text, 3);
//   main_spell = NNNN;
//   ds_list_add(attribute, ...attrs);
//   // ── inline skill attributes (replaces scr_skill_atr) ──
//   maxKD = N; MPcost = N; pointed = "..."; base_range = ...; range = base_range;
//   spell = main_spell; duration = N; cast_time = N; AOE_Len = N; AOE_Width = N;
//   is_moving = false; class = "..."; can_scale_range = true;
//   is_movement = false; is_knockback = false; is_crime = false;
//   metacategory = "..."; name = "..."; desc = "..."; branch = "...";
//   FMB = N; Armor_Piercing = 0; bArmor_Piercing = 0; Tags = "...";
//   mid_text = ds_list_find_value(global.skill_type, N);
//   // ── map_skills backfill (replaces scr_create_skill_map) ──
//   if (!ds_map_exists(map_skills, object_index)) {
//     var _m = ds_map_create();
//     ds_map_add(_m, "idName", object_get_name(object_index));
//     ds_map_add(_m, "main_spell", main_spell);
//     ...
//     ds_map_add_map(map_skills, object_get_name(object_index), _m);
//   }
//   [optional: filter = scr_xxx_filter; delete_on_line = true; target_group = N;]
//   click_snd = 1976;

export interface SkillCreateParams {
  spriteTag: GmlExpr;
  skill: GmlExpr;
  mainSpell: GmlExpr;
  attributes: GmlExpr[];
  /** Target type — determines pointed var and mid_text mapping */
  targeting?: string;
  /** Range: "vis", "range", or a number string */
  range?: string;
  cooldown?: number;
  manaCost?: number;
  duration?: number;
  aoeLength?: number;
  aoeWidth?: number;
  isMovement?: boolean;
  isMovingZone?: boolean;
  bonusRange?: boolean;
  skillClass?: string;
  metacategory?: string;
  branch?: string;
  pattern?: string;
  validators?: string;
  isKnockback?: boolean;
  isCrime?: boolean;
  fumble?: number;
  armorPiercing?: number;
  categories?: string[];
  tags?: string;
  filter?: GmlExpr;
  deleteOnLine?: boolean;
  targetGroup?: GmlExpr;
  clickSnd?: GmlExpr;
}

/**
 * Build the base_range expression from the range field value.
 * - "vis" → `owner.VSN`
 * - "range" → `owner.range` (also sets is_range = true)
 * - number string → `real(N)` or `num(N)`
 * - undefined → `num(0)`
 */
function rangeExpr(range: string | undefined): { expr: GmlExpr; isRange: boolean } {
  if (!range) return { expr: num(0), isRange: false };
  if (range === "vis") return { expr: dot(v("owner"), "VSN"), isRange: false };
  if (range === "range") return { expr: dot(v("owner"), "range"), isRange: true };
  const n = Number(range);
  if (!isNaN(n)) return { expr: num(n), isRange: false };
  return { expr: num(0), isRange: false };
}

/**
 * Map targeting string to mid_text skill_type index.
 * "No Target" → 4, "Target Object"/"Target Ally" → 1, "Target Point" → 2, else → 3
 */
function targetingToMidTextIndex(targeting: string | undefined): number {
  switch (targeting) {
    case "No Target": return 4;
    case "Target Object":
    case "Target Ally": return 1;
    case "Target Point": return 2;
    default: return 3; // "Target Area" or undefined
  }
}

export function skillCreate(p: SkillCreateParams): GmlStmt[] {
  const stmts: GmlStmt[] = [
    call("event_inherited"),
    assign(v("startcast_sprite_tag"), p.spriteTag),
    assign(v("skill"), p.skill),
    assign(
      v("info"),
      call("ds_list_find_value", gv("skill_info_text"), num(3)),
    ),
    assign(v("main_spell"), p.mainSpell),
    call(
      "ds_list_add",
      v("attribute"),
      ...p.attributes.map((a) =>
        call("ds_map_find_value", gv("attribute"), a),
      ),
    ),
  ];

  // ── Inline skill attributes (replaces scr_skill_atr call) ──
  const cooldown = p.cooldown ?? 0;
  const manaCost = p.manaCost ?? 0;
  const targeting = p.targeting ?? "No Target";
  const { expr: baseRangeExpr, isRange } = rangeExpr(p.range);
  const dur = p.duration ?? 0;
  const aoeLen = p.aoeLength ?? 0;
  const aoeW = p.aoeWidth ?? 0;
  const isMovement = p.isMovement ?? false;
  const isMovingZone = p.isMovingZone ?? false;
  const skillClass = p.skillClass ?? "Attack";
  const bonusRange = p.bonusRange ?? false;
  const metacategory = p.metacategory ?? "";
  const branch = p.branch ?? "";
  const pattern = p.pattern ?? "";
  const validators = p.validators ?? "";
  const isKnockback = p.isKnockback ?? false;
  const isCrime = p.isCrime ?? false;
  const fumble = p.fumble ?? 0;
  const ap = p.armorPiercing ?? 0;
  const tags = p.tags ?? "";
  const categories = p.categories ?? [];

  stmts.push(
    assign(v("maxKD"), num(cooldown)),
    assign(v("MPcost"), num(manaCost)),
    assign(v("pointed"), str(targeting)),
    assign(v("base_range"), baseRangeExpr),
    assign(v("range"), v("base_range")),
    assign(v("spell"), v("main_spell")),
    assign(v("duration"), num(dur)),
    assign(v("cast_time"), num(0)),
    assign(v("AOE_Len"), num(aoeLen)),
    assign(v("AOE_Width"), num(aoeW)),
    assign(v("is_moving"), bool(isMovingZone)),
    assign(v("class"), str(skillClass)),
    assign(v("can_scale_range"), bool(bonusRange)),
    assign(v("is_movement"), bool(isMovement)),
    assign(v("is_knockback"), bool(isKnockback)),
    assign(v("is_crime"), bool(isCrime)),
    assign(v("metacategory"), str(metacategory)),
    assign(v("name"), call("ds_map_find_value", gv("skill_name"), call("object_get_name", v("object_index")))),
    assign(v("desc"), call("ds_map_find_value", gv("skill_desc"), call("object_get_name", v("object_index")))),
    assign(v("branch"), str(branch)),
    assign(v("FMB"), num(fumble)),
    assign(v("Armor_Piercing"), num(ap)),
    assign(v("bArmor_Piercing"), num(ap)),
    assign(v("Tags"), str(tags)),
  );

  // mid_text assignment from pointed→skill_type mapping
  const midTextIdx = targetingToMidTextIndex(targeting);
  stmts.push(
    assign(v("mid_text"), call("ds_list_find_value", gv("skill_type"), num(midTextIdx))),
  );

  // Range text line (if range > 0, append range text)
  if (p.range && p.range !== "0") {
    stmts.push(
      compound("+", v("mid_text"),
        bin("+",
          bin("+",
            call("ds_list_find_value", gv("skill_type"), num(0)),
            call("string", v("range")),
          ),
          str("#"),
        ),
      ),
    );
  }

  if (isRange) {
    stmts.push(assign(v("is_range"), bool(true)));
  }

  // ── map_skills backfill ──
  // if (!ds_map_exists(map_skills, object_get_name(object_index))) { ... }
  const objName = call("object_get_name", v("object_index"));
  const mapCreate: GmlStmt[] = [
    assign(lv("m"), call("ds_map_create"), true),
    call("ds_map_add", lv("m"), str("idName"), objName),
    call("ds_map_add", lv("m"), str("main_spell"), v("main_spell")),
    call("ds_map_add", lv("m"), str("is_movement"), bool(isMovement)),
    call("ds_map_add", lv("m"), str("is_missile"), bool(false)),
    call("ds_map_add", lv("m"), str("Pattern"), str(pattern)),
    call("ds_map_add", lv("m"), str("Class"), str(skillClass)),
    call("ds_map_add", lv("m"), str("Bonus_Range"), bool(bonusRange)),
    call("ds_map_add", lv("m"), str("Branch"), str(branch)),
    call("ds_map_add", lv("m"), str("Metacategory"), str(metacategory)),
    call("ds_map_add", lv("m"), str("FMB"), num(fumble)),
    call("ds_map_add", lv("m"), str("AP"), num(ap)),
    call("ds_map_add", lv("m"), str("is_knockback"), bool(isKnockback)),
    call("ds_map_add", lv("m"), str("is_crime"), bool(isCrime)),
  ];

  // Category — ds_list
  if (categories.length > 0) {
    mapCreate.push(
      assign(lv("cats"), call("ds_list_create"), true),
    );
    for (const cat of categories) {
      mapCreate.push(call("ds_list_add", lv("cats"), str(cat)));
    }
    mapCreate.push(
      call("ds_map_add", lv("m"), str("Category"), lv("cats")),
      call("ds_map_set_list", lv("m"), str("Category")),
    );
  }

  mapCreate.push(
    call("ds_map_add", lv("m"), str("Start_Cast"), str(validators)),
    call("ds_map_add", lv("m"), str("Range"), str(p.range ?? "0")),
    call("ds_map_add", lv("m"), str("Target"), str(targeting)),
    call("ds_map_add", lv("m"), str("KD"), num(0)),
    call("ds_map_add", lv("m"), str("max_KD"), num(cooldown)),
    call("ds_map_add", lv("m"), str("max_KD_default"), num(cooldown)),
    call("ds_map_add", lv("m"), str("MP"), num(manaCost)),
    call("ds_map_add", lv("m"), str("is_moving_zone"), bool(isMovingZone)),
    call("ds_map_add", lv("m"), str("duration"), num(dur)),
    call("ds_map_add", lv("m"), str("AOE_Len"), num(aoeLen)),
    call("ds_map_add", lv("m"), str("AOE_Width"), num(aoeW)),
    call("ds_map_add", lv("m"), str("Tags"), str(tags)),
    call("ds_map_add_map", v("map_skills"), objName, lv("m")),
  );

  stmts.push(
    ifStmt(
      unary("!", call("ds_map_exists", v("map_skills"), objName)),
      block(...mapCreate),
    ),
  );

  // ── Optional trailing assignments ──
  if (p.filter !== undefined) {
    stmts.push(assign(v("filter"), p.filter));
  }
  if (p.deleteOnLine) {
    stmts.push(assign(v("delete_on_line"), bool(true)));
  }
  if (p.targetGroup !== undefined) {
    stmts.push(assign(v("target_group"), p.targetGroup));
  }
  stmts.push(assign(v("click_snd"), p.clickSnd ?? num(1976)));

  return stmts;
}

// ─── Macro: passiveCreate (passive skill Create_0) ────────────
//
// Pattern:
//   event_inherited();
//   info = ds_list_find_value(global.skill_info_text, 3);
//   scr_skill_atr("key");
//   [optional: attributes_names_to_open = [...]; attributes_value_to_open = N;]
//   [optional: level_to_open = N; tier_to_open = global.xxx;]
//   weapon = "sword";
//   [optional: add_turn = 0;]

export interface PassiveCreateParams {
  skillAtr: GmlExpr;
  weapon: GmlExpr;
  unlockAttrs?: GmlExpr[];
  unlockAttrValue?: GmlExpr;
  unlockLevel?: GmlExpr;
  unlockTier?: GmlExpr;
  addTurn?: GmlExpr;
}

export function passiveCreate(p: PassiveCreateParams): GmlStmt[] {
  const stmts: GmlStmt[] = [
    call("event_inherited"),
    assign(
      v("info"),
      call("ds_list_find_value", gv("skill_info_text"), num(3)),
    ),
    call("scr_skill_atr", p.skillAtr),
  ];

  if (p.unlockAttrs) {
    stmts.push(
      assign(v("attributes_names_to_open"), {
        t: "array_init",
        elements: p.unlockAttrs,
      } as GmlExpr),
    );
  }
  if (p.unlockAttrValue !== undefined) {
    stmts.push(assign(v("attributes_value_to_open"), p.unlockAttrValue));
  }
  if (p.unlockLevel !== undefined) {
    stmts.push(assign(v("level_to_open"), p.unlockLevel));
  }
  if (p.unlockTier) {
    stmts.push(assign(v("tier_to_open"), p.unlockTier as GmlExpr));
  }
  stmts.push(assign(v("weapon"), p.weapon));

  if (p.addTurn !== undefined) {
    stmts.push(assign(v("add_turn"), p.addTurn));
  }

  return stmts;
}

// ─── Macro: statApply (Other_25 stat contribution) ────────────
//
// Pattern:
//   var _x = formula;
//   var _y = formula;
//   with (owner) { X += _x; Y += _y; }

export interface StatApplyEntry {
  localName: string;
  formula: GmlExpr;
  stat: string;
}

export function statApply(entries: StatApplyEntry[]): GmlStmt[] {
  const locals: GmlStmt[] = entries.map((e) =>
    assign(
      { t: "var", name: e.localName, scope: "local" } as GmlExpr,
      e.formula,
      true,
    ),
  );

  const compounds: GmlStmt[] = entries.map((e) =>
    compound("+", v(e.stat), { t: "var", name: e.localName, scope: "local" }),
  );

  return [...locals, withStmt(v("owner"), ...compounds)];
}

// ─── Macro: icoCreate (icon skill Create_0) ───────────────────
//
// Pattern:
//   event_inherited();
//   child_skill = NNN;
//   event_perform_object(child_skill, ev_create, 0);
//   [optional: attributes_names_to_open = [...]; attributes_value_to_open = N;]
//   [optional: level_to_open = N; tier_to_open = global.xxx;]

export interface IcoCreateParams {
  childSkill: GmlExpr;
  unlockAttrs?: GmlExpr[];
  unlockAttrValue?: GmlExpr;
  unlockLevel?: GmlExpr;
  unlockTier?: GmlExpr;
}

export function icoCreate(p: IcoCreateParams): GmlStmt[] {
  const stmts: GmlStmt[] = [
    call("event_inherited"),
    assign(v("child_skill"), p.childSkill),
    call("event_perform_object", v("child_skill"), gmlMacro("ev_create"), num(0)),
  ];

  if (p.unlockAttrs) {
    stmts.push(
      assign(v("attributes_names_to_open"), {
        t: "array_init",
        elements: p.unlockAttrs,
      } as GmlExpr),
    );
  }
  if (p.unlockAttrValue !== undefined) {
    stmts.push(assign(v("attributes_value_to_open"), p.unlockAttrValue));
  }
  if (p.unlockLevel !== undefined) {
    stmts.push(assign(v("level_to_open"), p.unlockLevel));
  }
  if (p.unlockTier) {
    stmts.push(assign(v("tier_to_open"), p.unlockTier));
  }

  return stmts;
}

// ─── Macro: spellCreate (spell effect Create_0) ───────────────
//
// Pattern:
//   event_inherited();
//   [optional: scr_damage_init(); scr_light_off(); scr_set_lt();]
//   key = value; ...
//   [optional: scr_audio_play_at(choose(...));]

export interface SpellCreateAssign {
  name: string;
  value: GmlExpr;
}

export interface SpellCreateParams {
  initCalls?: string[];
  assigns: SpellCreateAssign[];
  audioChoose?: GmlExpr[];
}

export function spellCreate(p: SpellCreateParams): GmlStmt[] {
  const stmts: GmlStmt[] = [call("event_inherited")];

  if (p.initCalls) {
    for (const fn of p.initCalls) {
      stmts.push(call(fn));
    }
  }

  for (const a of p.assigns) {
    stmts.push(assign(v(a.name), a.value));
  }

  if (p.audioChoose) {
    stmts.push(call("scr_audio_play_at", call("choose", ...p.audioChoose)));
  }

  return stmts;
}

// ─── Macro: buffCreate (buff Create_0) ────────────────────────
//
// Pattern:
//   event_inherited();
//   key = value; ...
//   scr_buff_atr();
//   key = value; ...

export interface BuffCreateParams {
  preBuffAtr: SpellCreateAssign[];
  postBuffAtr: SpellCreateAssign[];
}

export function buffCreate(p: BuffCreateParams): GmlStmt[] {
  const stmts: GmlStmt[] = [call("event_inherited")];

  for (const a of p.preBuffAtr) {
    stmts.push(assign(v(a.name), a.value));
  }

  stmts.push(call("scr_buff_atr"));

  for (const a of p.postBuffAtr) {
    stmts.push(assign(v(a.name), a.value));
  }

  return stmts;
}

// ─── Macro: buffDataAdd (buff Alarm_2 data add) ───────────────
//
// Pattern:
//   event_inherited();
//   ds_map_add(data, "Key", value); ...

export interface BuffDataEntry {
  key: GmlExpr;
  value: GmlExpr;
}

export function buffDataAdd(entries: BuffDataEntry[]): GmlStmt[] {
  return [
    call("event_inherited"),
    ...entries.map((e) => call("ds_map_add", v("data"), e.key, e.value)),
  ];
}

// ─── Domain Semantic Macros ──────────────────────────────────
// These represent modder-meaningful "black boxes" — not just
// pattern compression but domain-level building blocks.
// Lower-level helpers (guardBothExist, distanceCheck, chargeMove,
// playerUIRefresh) are internal to chargeHandler — not user-facing.

/**
 * Guard: if both owner and target exist → thenBody, else event_inherited.
 * INTERNAL — auto-injected by chargeHandler, not a user macro.
 */
function guardBothExist(...thenBody: GmlStmt[]): GmlStmt {
  return ifStmt(
    shortCircuit(
      "&&",
      call("instance_exists", v("owner")),
      call("instance_exists", v("target")),
    ),
    block(...thenBody),
    block(call("event_inherited")),
  );
}

/**
 * Distance check: recalculate turn_count, xx, yy from owner→target.
 * INTERNAL — auto-injected by chargeHandler.
 */
function distanceCheck(): GmlStmt[] {
  return [
    assign(
      v("turn_count"),
      call("scr_tile_distance_min", v("owner"), v("target")),
    ),
    assign(v("xx"), call("scr_round_cell", dot(v("owner"), "x"))),
    assign(v("yy"), call("scr_round_cell", dot(v("owner"), "y"))),
  ];
}

/**
 * Charge move: with(owner) path-move toward target + reschedule alarm.
 * INTERNAL — auto-injected by chargeHandler for approach phase.
 */
function chargeMoveInternal(stepDelay: GmlExpr = num(2)): GmlStmt[] {
  return [
    withStmt(
      v("owner"),
      call("scr_movementDust"),
      ifStmt(
        unary(
          "!",
          call("scr_one_path_move", otherVar("target"), bool(true), v("id")),
        ),
        block(call("instance_destroy", otherVar("id"))),
      ),
    ),
    assign(idx(v("alarm"), num(0)), stepDelay),
  ];
}

/**
 * Player UI refresh: fog + panel update after attack.
 * INTERNAL — auto-injected by chargeHandler after arrival body.
 */
function playerUIRefreshInternal(): GmlStmt {
  return ifStmt(
    call("is_player", v("owner")),
    block(
      withStmt(gmlMacro("o_player"), call("event_user", num(5))),
      withStmt(gmlMacro("o_fogrender"), call("event_user", num(2))),
    ),
  );
}

// ═══════════════════════════════════════════════════════════════
// User-facing domain macros
// ═══════════════════════════════════════════════════════════════

/**
 * chargeHandler — "冲锋攻击处理器"
 *
 * A complete handler for charge-type skills (Alarm_0).
 *
 * Hook-level boilerplate (auto-injected, NOT part of chargeHandler's description):
 *   - instance_exists guard + else { event_inherited() }
 *   - is_player() → event_user(5) + fogrender event_user(2)
 *
 * chargeHandler's own behavior:
 *   - Distance calculation (turn_count = scr_tile_distance_min)
 *   - lock_turn check (skip movement if locked)
 *   - Step movement (dust + path_move + abort on fail + alarm reschedule)
 *   - xx/yy coordinate snapshot update
 *
 * @param stepDelay — alarm[0] reschedule value (movement speed). Default 2.
 * @param children — what to do when arrived (the modder's body).
 */
export interface ChargeHandlerParams {
  stepDelay?: GmlExpr;
}

export function chargeHandler(children: GmlStmt[], params?: ChargeHandlerParams): GmlStmt[] {
  const delay = params?.stepDelay ?? num(2);
  return [
    guardBothExist(
      ...distanceCheck(),
      ifStmt(
        shortCircuit(
          "&&",
          bin(">", v("turn_count"), num(1)),
          call("ds_list_empty", dot(v("owner"), "lock_turn")),
        ),
        block(...chargeMoveInternal(delay)),
        block(
          ...children,
          playerUIRefreshInternal(),
          call("event_inherited"),
        ),
      ),
    ),
  ];
}

/**
 * triggerPassive — "触发被动"
 * Calls scr_skill_call_passive(passiveId, owner).
 */
export function triggerPassive(passiveId: GmlExpr): GmlStmt[] {
  return [call("scr_skill_call_passive", passiveId, v("owner"))];
}

/**
 * triggerBuff — "触发增益"
 * Calls scr_skill_call_buff(buffId, owner).
 */
export function triggerBuff(buffId: GmlExpr): GmlStmt[] {
  return [call("scr_skill_call_buff", buffId, v("owner"))];
}

/**
 * skillAttack — "攻击判定"
 *
 * Core combat primitive (55 usages across Alarm_0 files).
 * Calls scr_skill_attack(weaponType) inside with(owner).
 * Returns `hit` (bool) as a local variable.
 *
 * Side effect: sets `owner.is_deal_damage` (truthy = actual damage dealt).
 * This is a GML engine quirk — see "implicit variable chip" design doc.
 *
 * @param weaponType — "sword", "axe", "mace", "dagger", "spear", "2hsword",
 *   "2hStaff", "shield", "noWeapon", "any", or dynamic (other.type).
 */
export function skillAttack(weaponType: GmlExpr): GmlStmt[] {
  return [
    assign(lv("hit"), call("scr_skill_attack", weaponType), true),
  ];
}

/**
 * hitVfx — "命中特效"
 *
 * Visual effect on hit (25 usages). Creates a hit deformation object
 * at the target's position. Pure visual — no gameplay effect.
 *
 * The spriteId is actually an OBJECT index (not sprite):
 *   5615 = o_hit_slash (default), 5616 = o_hit_blunt,
 *   5617 = o_hit_pirce_new, 5610 = o_hit_rapture,
 *   5606 = o_hit_specialstrike, 5618 = o_hit_advance,
 *   5598 = o_bloodletterng_hit
 *
 * If omitted, scr_hit_deformation auto-selects based on DamageType.
 *
 * @param vfxObjectId — hit effect object index (optional).
 */
export function hitVfx(vfxObjectId?: GmlExpr): GmlStmt[] {
  if (vfxObjectId !== undefined) {
    return [call("scr_hit_deformation", otherVar("target"), vfxObjectId)];
  }
  return [call("scr_hit_deformation", otherVar("target"))];
}

/**
 * createImpact — "创建着弹效果"
 *
 * Creates an impact spell object at the target's position.
 * Pattern: if (instance_exists(target)) { scr_skill_create_impact(target.x, target.y) }
 */
export function createImpact(): GmlStmt[] {
  return [
    ifStmt(
      call("instance_exists", v("target")),
      block(
        call("scr_skill_create_impact", dot(v("target"), "x"), dot(v("target"), "y")),
      ),
    ),
  ];
}

/**
 * tempEffect — "临时属性效果"
 *
 * Apply a temporary stat modification to a target (11 usages).
 * Calls scr_temp_effect_update(source, target, stat, -value, duration, stacks).
 *
 * The negative sign is applied internally — pass positive values.
 * Source defaults to object_index (the skill object).
 *
 * @param stat — attribute key, e.g. "Bleeding_Resistance", "Damage_Received"
 * @param value — effect magnitude (GmlExpr, positive = debuff amount)
 * @param duration — duration in turns
 * @param stacks — maximum stack count
 */
export interface TempEffectParams {
  stat: GmlExpr;
  localVar: GmlExpr;
  duration: GmlExpr;
  stacks: GmlExpr;
}

export function tempEffect(p: TempEffectParams): GmlStmt[] {
  return [
    call(
      "scr_temp_effect_update",
      lv("_object_index"),
      lv("_target"),
      p.stat,
      unary("-", p.localVar),
      p.duration,
      p.stacks,
    ),
  ];
}

/**
 * meleeStrike — "近战打击" (COMPOSITE convenience macro)
 *
 * Combines skillAttack + hitVfx + tempEffect into a single melee attack block.
 * Includes melee range check (turn_count == 1), scope bridging, and local var setup.
 *
 * For finer control, use skillAttack/hitVfx/tempEffect individually.
 */
export interface OnHitEffect {
  stat: GmlExpr;      // e.g. str("Bleeding_Resistance")
  localName: string;  // e.g. "_bleed_res" — for the local var declaration
  value: GmlExpr;    // formula for effect magnitude (positive = buff, the sign is applied internally)
  duration: GmlExpr;  // turns
  stacks: GmlExpr;    // stack count
}

export interface MeleeStrikeParams {
  attackStyle: GmlExpr;  // e.g. str("sword") — controls scr_skill_attack param
  hitVfx: GmlExpr;       // e.g. num(5615) — object index for scr_hit_deformation
  onHitEffects: OnHitEffect[];
}

/** Generate a local var name from stat name: "Bleeding_Resistance" → "_bleed_res".
 * Used by registry adapter to derive localVar for tempEffect/meleeStrike. */
export function statToLocalName(stat: string): string {
  const parts = stat.toLowerCase().split("_");
  if (parts.length >= 2) {
    // First part: stem (remove common suffixes), second part: first 3 chars
    return `_${stemWord(parts[0])}_${parts[1].slice(0, 3)}`;
  }
  return `_${stemWord(parts[0])}`;
}

/** Simple English word stemming for local variable naming. */
function stemWord(word: string): string {
  if (word.endsWith("ing")) return word.slice(0, -3);   // bleeding → bleed
  if (word.endsWith("tion")) return word.slice(0, -4);  // reduction → reduc
  if (word.endsWith("ance")) return word.slice(0, -4);  // resistance → resist... wait, only applied to first part
  if (word.endsWith("ence")) return word.slice(0, -4);
  return word;
}

export function meleeStrike(p: MeleeStrikeParams): GmlStmt[] {
  // Local var declarations for debuff formulas
  const localDecls = p.onHitEffects.map((e) =>
    assign(lv(e.localName), e.value, true),
  );

  // Scope bridging: capture target and object_index before entering with(owner)
  const scopeBridge = [
    assign(lv("_target"), v("target"), true),
    assign(lv("_object_index"), v("object_index"), true),
  ];

  // Debuff applications inside the hit check
  const effectCalls = p.onHitEffects.map((e) =>
    call(
      "scr_temp_effect_update",
      lv("_object_index"),
      lv("_target"),
      e.stat,
      unary("-", lv(e.localName)),
      e.duration,
      e.stacks,
    ),
  );

  const attackBody: GmlStmt[] = [
    ...localDecls,
    ...scopeBridge,
    withStmt(
      v("owner"),
      assign(lv("hit"), call("scr_skill_attack", p.attackStyle), true),
      call("scr_hit_deformation", otherVar("target"), p.hitVfx),
      ifStmt(
        shortCircuit("&&", lv("hit"), v("is_deal_damage")),
        block(...effectCalls),
      ),
    ),
  ];

  // Wrap in melee range check
  return [
    ifStmt(
      bin("==", v("turn_count"), num(1)),
      block(...attackBody),
    ),
  ];
}

// ═══════════════════════════════════════════════════════════════
// Legacy exports — keep old names for existing test compatibility
// These are re-exports of internal functions for tests that
// directly call them. New code should use chargeHandler instead.
// ═══════════════════════════════════════════════════════════════

export {
  guardBothExist,
  distanceCheck,
  chargeMoveInternal as chargeMove,
  playerUIRefreshInternal as playerUIRefresh,
};

// ═══════════════════════════════════════════════════════════════
// Projectile/AoE Hit Domain Macros
// ═══════════════════════════════════════════════════════════════

/**
 * tempEffectSelf — "给自己加临时效果"
 *
 * Apply a temporary stat buff/debuff to the OWNER (self), used inside with(owner).
 * Source = other.object_index (the spell/projectile object).
 * Target = id (self/owner).
 *
 * Unlike tempEffect (which targets enemies with scope bridging),
 * this operates inside with(owner) scope using other.object_index as source.
 *
 * The value is passed as-is — positive = buff, negative = debuff.
 * scr_atr_calc_combat() is NOT included here; projectileAttack handles it.
 */
export interface TempEffectSelfParams {
  stat: GmlExpr;
  value: GmlExpr;
  duration: GmlExpr;
  stacks: GmlExpr;
}

export function tempEffectSelf(p: TempEffectSelfParams): GmlStmt[] {
  return [
    call(
      "scr_temp_effect_update",
      otherVar("object_index"),
      v("id"),
      p.stat,
      p.value,
      p.duration,
      p.stacks,
    ),
  ];
}

/**
 * projectileAttack — "弹射物攻击判定"
 *
 * Wraps scr_skill_attack inside with(owner).
 * The modder provides the body after attack (e.g. conditional tempEffectSelf).
 *
 * scr_atr_calc_combat() is appended by default (common case when you apply
 * temp effects to self). Pass atrCalcCombat: false to suppress.
 *
 * Expansion (default):
 * ```gml
 * with (owner) {
 *     scr_skill_attack("sword");
 *     ...children
 *     scr_atr_calc_combat();
 * }
 * ```
 *
 * @param weaponType — weapon type for scr_skill_attack
 * @param children — statements after attack (e.g. conditional tempEffectSelf)
 * @param opts.atrCalcCombat — append scr_atr_calc_combat() (default true)
 */
export function projectileAttack(
  weaponType: GmlExpr,
  children: GmlStmt[],
  opts?: { atrCalcCombat?: boolean },
): GmlStmt[] {
  const doCalc = opts?.atrCalcCombat !== false;
  return [
    withStmt(
      v("owner"),
      call("scr_skill_attack", weaponType),
      ...children,
      ...(doCalc ? [call("scr_atr_calc_combat")] : []),
    ),
  ];
}

/**
 * combatImpact — "弹射物命中视觉"
 *
 * Creates a spell impact visual at the target's position.
 * Only fires if target still exists (instance_exists check).
 *
 * Expansion:
 * ```gml
 * if (instance_exists(target)) {
 *     scr_skill_create_impact(target.x, target.y);
 * }
 * ```
 */
export function combatImpact(): GmlStmt[] {
  return [
    ifStmt(
      call("instance_exists", v("target")),
      block(
        call("scr_skill_create_impact", dot(v("target"), "x"), dot(v("target"), "y")),
      ),
    ),
  ];
}

/**
 * hitDisplacement — "受击晃动"
 *
 * Adds visual displacement (hit flash + sprite distortion) to the target.
 * diss is a pure visual parameter — NOT aggro/threat.
 *
 * Expansion: `with (target) { diss += amount; }`
 *
 * @param amount — displacement amount (typically 100)
 */
export function hitDisplacement(amount: GmlExpr): GmlStmt[] {
  return [withStmt(v("target"), compound("+", v("diss"), amount))];
}

/**
 * Offhand dual-wield block — INTERNAL boilerplate.
 *
 * Generates the dual-wield offhand attack logic:
 * - Checks is_middle && is_player(owner) && scr_two_hands_check()
 * - Checks dual_wielding_training passive
 * - Finds offhand target from target_execute_array
 * - Creates o_offhand_atack_skill instance
 *
 * @param weaponType — used for scr_is_right_hand_type / scr_is_weapon_type checks
 */
function offhandBlock(weaponType: GmlExpr): GmlStmt {
  return ifStmt(
    shortCircuit(
      "&&",
      v("is_middle"),
      call("is_player", v("owner")),
      call("scr_two_hands_check"),
    ),
    block(
      ifStmt(
        shortCircuit(
          "&&",
          call("instance_exists", gmlMacro("o_pass_skill_dual_wielding_training")),
          scopedVar("is_open", "o_pass_skill_dual_wielding_training"),
        ),
        block(
          // Find offhand target
          ifStmt(
            shortCircuit(
              "||",
              unary("!", v("offhand_target")),
              unary("!", call("instance_exists", v("offhand_target"))),
              unary("!", call("object_is_ancestor", dot(v("offhand_target"), "object_index"), gmlMacro("o_enemy"))),
            ),
            block(
              assign(v("offhand_target"), num(-4)),
              forLoop(
                assign(lv("i"), num(0), true),
                bin("<", lv("i"), call("array_length", v("target_execute_array"))),
                block(postfix("++", lv("i"))),
                assign(lv("_target"), idx(v("target_execute_array"), lv("i")), true),
                ifStmt(
                  shortCircuit(
                    "&&",
                    call("instance_exists", lv("_target")),
                    call("object_is_ancestor", dot(lv("_target"), "object_index"), gmlMacro("o_enemy")),
                  ),
                  block(assign(v("offhand_target"), lv("_target"))),
                ),
              ),
            ),
          ),
          // Execute offhand attack
          ifStmt(
            v("offhand_target"),
            block(
              assign(lv("_slot"), num(4731), true),
              ifStmt(
                call("scr_is_right_hand_type", weaponType),
                block(
                  ifStmt(
                    unary("!", call("scr_is_weapon_type", weaponType)),
                    block(assign(lv("_slot"), num(4729))),
                  ),
                ),
              ),
              withStmt(
                call("instance_create_depth", v("x"), v("y"), num(0), gmlMacro("o_offhand_atack_skill")),
                assign(v("target"), otherVar("offhand_target")),
                assign(idx(v("alarm"), num(0)), num(1)),
                assign(v("owner"), otherVar("id")),
                assign(v("slot"), lv("_slot")),
                assign(v("destroy_after_hit"), bool(true)),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * projectileHitHandler — "弹射物命中处理器"
 *
 * @deprecated Use assembleEvent() from codegen/assemble-event.ts instead.
 * Guard/category/offhand are now hook-level boilerplate (codegen/hook-boilerplate.ts),
 * not macro behavior. This function is kept for test backward-compatibility only.
 *
 * A complete handler for projectile/AoE hit events (Other_10).
 * Injects all boilerplate that modders shouldn't need to know:
 *
 * Boilerplate (auto-injected):
 *   1. Guard: if(!instance_exists(owner)) exit
 *   2. category = "weapon" (if isWeaponAttack, default true)
 *   3. AoE zone skip: if(target.object_index != o_skill_aoe_zone)
 *   4. Dual-wield offhand block (if offhand enabled, for AoE projectiles)
 *
 * @param children — modder's hit logic (inside the AoE zone skip guard)
 * @param params — handler configuration
 */
export interface ProjectileHitHandlerParams {
  weaponType: string;
  /** Set category = "weapon" for Right on Target passive. Default true. */
  isWeaponAttack?: boolean;
  /** Inject dual-wield offhand block. Default true. */
  offhand?: boolean;
  /** Whether this is an AoE projectile (affects skip-zone guard + offhand is_middle check). Default true. */
  isAoe?: boolean;
}

export function projectileHitHandler(
  children: GmlStmt[],
  params: ProjectileHitHandlerParams,
): GmlStmt[] {
  const result: GmlStmt[] = [];

  // 1. Guard: if(!instance_exists(owner)) exit
  result.push(
    ifStmt(unary("!", call("instance_exists", v("owner"))), block(exitStmt)),
  );

  // 2. Category
  if (params.isWeaponAttack !== false) {
    result.push(assign(v("category"), str("weapon")));
  }

  // 3. Skip AoE zone wrapper
  if (params.isAoe !== false) {
    result.push(
      ifStmt(
        bin("!=", dot(v("target"), "object_index"), gmlMacro("o_skill_aoe_zone")),
        block(...children),
      ),
    );
  } else {
    result.push(...children);
  }

  // 4. Offhand
  if (params.offhand !== false && params.isAoe !== false) {
    result.push(offhandBlock(str(params.weaponType)));
  }

  return result;
}

/** @deprecated Use OnHitEffect instead. */
export interface TempDebuff {
  localName: string;
  stat: string;
  formula: GmlExpr;
  duration: number;
  stacks: number;
}

/** @deprecated Use MeleeStrikeParams instead. */
export interface MeleeAttackParams {
  weaponType: string;
  deformationSprite: number;
  debuffs: TempDebuff[];
}

/** @deprecated Use meleeStrike instead. Legacy wrapper for test compatibility. */
export function meleeAttackBlock(p: MeleeAttackParams): GmlStmt[] {
  const localDecls = p.debuffs.map((d) =>
    assign(lv(d.localName), d.formula, true),
  );
  const scopeBridge = [
    assign(lv("_target"), v("target"), true),
    assign(lv("_object_index"), v("object_index"), true),
  ];
  const debuffCalls = p.debuffs.map((d) =>
    call(
      "scr_temp_effect_update",
      lv("_object_index"),
      lv("_target"),
      str(d.stat),
      unary("-", lv(d.localName)),
      num(d.duration),
      num(d.stacks),
    ),
  );
  return [
    ...localDecls,
    ...scopeBridge,
    withStmt(
      v("owner"),
      assign(lv("hit"), call("scr_skill_attack", str(p.weaponType)), true),
      call("scr_hit_deformation", otherVar("target"), num(p.deformationSprite)),
      ifStmt(
        shortCircuit("&&", lv("hit"), v("is_deal_damage")),
        block(...debuffCalls),
      ),
    ),
  ];
}
