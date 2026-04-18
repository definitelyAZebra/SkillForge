/**
 * Trait field definitions — data-driven form rendering for EntityMeta.
 *
 * Each TraitFieldDef describes one form field:
 *   - Which entity kinds show it
 *   - What input type to render
 *   - UI grouping for visual organization
 *
 * Adding a new trait: 1) add field to EntityMeta, 2) add TraitFieldDef here.
 * EntityEditor renders automatically — no template changes needed.
 */

import type { EntityKindValue } from "./entity";

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

export type TraitFieldType =
  | "boolean"
  | "string"
  | "number"
  | "string[]"
  | "entityRef"
  | "select"
  | "multiSelect";

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly desc?: string;
}

export interface TraitFieldDef {
  /** Key in EntityMeta — must match a field name. */
  readonly key: string;
  /** Display label (Chinese). */
  readonly label: string;
  /** Optional description shown below the label. */
  readonly desc?: string;
  /** Input type for the form renderer. */
  readonly type: TraitFieldType;
  /** Which entity kinds display this field. */
  readonly kinds: readonly EntityKindValue[];
  /** UI section grouping. */
  readonly group: string;
  /** Placeholder text for string/number inputs. */
  readonly placeholder?: string;
  /** Options for "select" type fields. */
  readonly options?: readonly SelectOption[];
  /** Dynamic options derived from project skillTrees. Overrides static options. */
  readonly optionsFrom?: "branches" | "tiers";
  /** For "entityRef": only show entities of these kinds. */
  readonly filterKinds?: readonly EntityKindValue[];
}

export interface TraitGroup {
  readonly key: string;
  readonly label: string;
}

// ═══════════════════════════════════════════════════════════════
// Groups — display order
// ═══════════════════════════════════════════════════════════════

export const TRAIT_GROUPS: readonly TraitGroup[] = [
  { key: "combat", label: "战斗行为" },
  { key: "init", label: "技能初始化" },
  { key: "skillPos", label: "技能定位" },
  { key: "skillValues", label: "战斗数值" },
  { key: "unlock", label: "解锁条件" },
  { key: "advanced", label: "高级选项" },
];

// ═══════════════════════════════════════════════════════════════
// Field registry
// ═══════════════════════════════════════════════════════════════

export const TRAIT_FIELDS: readonly TraitFieldDef[] = [
  // ── combat group ──
  {
    key: "isWeaponAttack", label: "武器攻击", desc: "设置 category = \"weapon\"",
    type: "boolean", kinds: ["shell", "aoe", "impact", "target"], group: "combat",
  },
  {
    key: "offhand", label: "双持副手", desc: "生成双持副手攻击逻辑",
    type: "boolean", kinds: ["shell", "target"], group: "combat",
  },
  {
    key: "weaponType", label: "武器类型", desc: "双持判定用: sword, axe, mace, dagger, spear...",
    type: "string", kinds: ["shell", "target"], group: "combat",
    placeholder: "e.g. sword",
  },
  {
    key: "isAoe", label: "AoE", desc: "跳过 o_skill_aoe_zone 目标",
    type: "boolean", kinds: ["shell", "aoe"], group: "combat",
  },

  // ── skill init group ──
  {
    key: "spriteTag", label: "施法动画标签", placeholder: "e.g. whirlwind",
    type: "string", kinds: ["skill"], group: "init",
  },
  {
    key: "mainSpell", label: "主法术对象", desc: "项目中的 spell entity",
    type: "entityRef", kinds: ["skill"], group: "init",
    filterKinds: ["shell", "aoe", "impact", "target", "birth"],
  },
  {
    key: "attributes", label: "依赖属性", placeholder: "STR, AGL, Might ...",
    desc: "多值用逗号分隔",
    type: "string[]", kinds: ["skill"], group: "init",
  },
  {
    key: "filter", label: "目标过滤脚本", desc: "AOE 范围格子的过滤规则",
    type: "select", kinds: ["skill"], group: "init",
    options: [
      { value: "scr_filter", label: "无过滤 (默认)", desc: "所有格子有效" },
      { value: "scr_barrier_filter", label: "障碍物检查", desc: "远程技能视线检查 (LOS)" },
      { value: "scr_line_filter", label: "直线路径", desc: "近战突进类，允许穿过单位" },
      { value: "scr_path_filter", label: "完整寻路", desc: "移动技能，AStar 寻路" },
      { value: "scr_no_collision_filter", label: "无碰撞", desc: "不与物体重叠" },
      { value: "scr_no_collision_filter_all", label: "户外放置", desc: "仅室外空地" },
      { value: "scr_no_collision_not_instance_filter", label: "无碰撞(无实例)", desc: "不与实例重叠" },
      { value: "scr_water_filter", label: "水面", desc: "水域交互" },
      { value: "scr_water_barier_filter", label: "水面+障碍", desc: "水域+障碍物" },
      { value: "scr_water_full_collision_barrier_filter", label: "水面+完全碰撞", desc: "水域+完全碰撞+障碍物" },
      { value: "scr_planar_exchange_filter", label: "传送", desc: "传送技能专用" },
    ],
  },
  {
    key: "deleteOnLine", label: "路径可达检查",
    desc: "移动/突进类技能启用，隐藏路径被阻挡的格子",
    type: "boolean", kinds: ["skill"], group: "init",
  },
  {
    key: "clickSnd", label: "点击音效 ID", placeholder: "默认 1976",
    type: "number", kinds: ["skill"], group: "init",
  },

  // ── unlock group (ico fields collapsed into skill) ──
  {
    key: "unlockAttrs", label: "解锁属性", placeholder: "STR, AGL, Might ...",
    desc: "多值用逗号分隔",
    type: "string[]", kinds: ["skill"], group: "unlock",
  },
  {
    key: "unlockAttrValue", label: "解锁属性值",
    type: "number", kinds: ["skill"], group: "unlock",
  },
  {
    key: "unlockLevel", label: "解锁等级",
    type: "number", kinds: ["skill"], group: "unlock",
  },
  {
    key: "unlockTier", label: "解锁阶层",
    desc: "技能树阶层 — 从项目技能树数据动态加载",
    type: "select", kinds: ["skill"], group: "unlock",
    optionsFrom: "tiers",
  },

  // ── skillPos group — 技能定位 ──
  {
    key: "targeting", label: "目标类型",
    desc: "Target 列 — 决定 pointed/mid_text",
    type: "select", kinds: ["skill"], group: "skillPos",
    options: [
      { value: "No Target", label: "无目标 (自身)", desc: "mid_text type4" },
      { value: "Target Object", label: "目标单位", desc: "mid_text type1" },
      { value: "Target Ally", label: "目标友方", desc: "mid_text type1" },
      { value: "Target Point", label: "目标地点", desc: "mid_text type2" },
      { value: "Target Area", label: "目标区域", desc: "mid_text type3" },
    ],
  },
  {
    key: "range", label: "射程",
    desc: "Range 列 — 决定 base_range 和施法距离",
    type: "select", kinds: ["skill"], group: "skillPos",
    options: [
      { value: "0", label: "0 (无射程)", desc: "自身/近身技能" },
      { value: "1", label: "1 (近战)", desc: "近战邻接格" },
      { value: "2", label: "2" },
      { value: "3", label: "3" },
      { value: "4", label: "4" },
      { value: "5", label: "5" },
      { value: "6", label: "6" },
      { value: "7", label: "7" },
      { value: "8", label: "8" },
      { value: "9", label: "9" },
      { value: "10", label: "10" },
      { value: "12", label: "12" },
      { value: "15", label: "15" },
      { value: "vis", label: "视距 (vis)", desc: "base_range = owner.VSN" },
      { value: "range", label: "武器射程 (range)", desc: "base_range = owner.range, 同时 is_range=true" },
    ],
  },
  {
    key: "skillClass", label: "技能类别",
    desc: "Class 列 — 运行时分类，影响 AI 优先级等 (与 Category 多选标记不同)",
    type: "select", kinds: ["skill"], group: "skillPos",
    options: [
      { value: "skill", label: "skill", desc: "物理/近战类技能 (162个)" },
      { value: "spell", label: "spell", desc: "法术类技能 (92个)" },
      { value: "attack", label: "attack", desc: "普攻替代型 (2个，极少)" },
    ],
  },
  {
    key: "metacategory", label: "元类别",
    desc: "Metacategory — 影响图标 tooltip 颜色/分类、解锁计数。运行时硬判断，不可自创",
    type: "select", kinds: ["skill"], group: "skillPos",
    options: [
      { value: "weapon", label: "weapon", desc: "武器类 (近战物理系, 52个)" },
      { value: "utility", label: "utility", desc: "通用类 (生存/辅助, 33个)" },
      { value: "sorcery", label: "sorcery", desc: "法术类 (魔法系, 31个)" },
    ],
  },
  {
    key: "branch", label: "技能分支",
    desc: "Branch 列 — 从项目技能树数据动态加载",
    type: "select", kinds: ["skill"], group: "skillPos",
    optionsFrom: "branches",
  },
  {
    key: "categories", label: "所属分类",
    desc: "Category 多选标记 — 存入 map_skills 的 Category ds_list，影响 AI/UI 归类",
    type: "multiSelect", kinds: ["skill"], group: "skillPos",
    options: [
      { value: "Attack", label: "Attack", desc: "攻击型 (CSV col22)" },
      { value: "Stance", label: "Stance", desc: "架势/姿态型 (CSV col23)" },
      { value: "Charge", label: "Charge", desc: "冲锋/突进型 (CSV col24)" },
      { value: "Maneuver", label: "Maneuver", desc: "机动型 (CSV col25)" },
      { value: "Spell", label: "Spell", desc: "法术施放型 (CSV col26)" },
    ],
  },

  // ── skillValues group — 战斗数值 ──
  {
    key: "cooldown", label: "冷却回合",
    desc: "KD 列 — max_KD / max_KD_default",
    type: "number", kinds: ["skill"], group: "skillValues",
    placeholder: "0",
  },
  {
    key: "manaCost", label: "魔力消耗",
    desc: "MP 列",
    type: "number", kinds: ["skill"], group: "skillValues",
    placeholder: "0",
  },
  {
    key: "duration", label: "持续回合",
    desc: "duration 列",
    type: "number", kinds: ["skill"], group: "skillValues",
    placeholder: "0",
  },
  {
    key: "fumble", label: "失误率",
    desc: "FMB 列",
    type: "number", kinds: ["skill"], group: "skillValues",
    placeholder: "0",
  },
  {
    key: "armorPiercing", label: "穿甲",
    desc: "AP 列",
    type: "number", kinds: ["skill"], group: "skillValues",
    placeholder: "0",
  },

  // ── advanced group — 高级选项 ──
  {
    key: "pattern", label: "AOE 形状",
    desc: "Pattern — scr_create_aoe 中硬编码的 AOE 铺设形状",
    type: "select", kinds: ["skill"], group: "advanced",
    options: [
      { value: "normal", label: "normal (标准)", desc: "方向锥形展开 (AOE_Len×Width)，绝大多数技能" },
      { value: "line", label: "line (直线)", desc: "同 normal 但标记 is_line_pattern" },
      { value: "circle", label: "circle (圆形)", desc: "以施法者为中心，中心格空" },
      { value: "pyramid", label: "pyramid (三角)", desc: "向前扩散的三角形" },
      { value: "pyramid_shift", label: "pyramid_shift (偏移三角)", desc: "同 pyramid 但偏移半格" },
      { value: "five", label: "five (五格)", desc: "十字+对角的 5 格图案" },
    ],
  },
  {
    key: "validators", label: "施法验证",
    desc: "Validators — 施法前的额外验证脚本，影响 AI 选择优先级",
    type: "select", kinds: ["skill"], group: "advanced",
    options: [
      { value: "", label: "无 (默认)", desc: "不做额外验证" },
      { value: "AVOID_TILEMARKS", label: "AVOID_TILEMARKS", desc: "目标格有地面效果 (火/毒) 时降低 AI 优先级 -50，用于 Stance/Buff" },
      { value: "DASH", label: "DASH", desc: "冲锋类技能的特殊寻路验证" },
    ],
  },
  {
    key: "aoeLength", label: "AOE 长度",
    desc: "AOE_Len 列",
    type: "number", kinds: ["skill"], group: "advanced",
    placeholder: "0",
  },
  {
    key: "aoeWidth", label: "AOE 宽度",
    desc: "AOE_Width 列",
    type: "number", kinds: ["skill"], group: "advanced",
    placeholder: "0",
  },
  {
    key: "bonusRange", label: "额外射程",
    desc: "can_scale_range — 允许装备/buff 增加该技能的施法距离",
    type: "boolean", kinds: ["skill"], group: "advanced",
  },
  {
    key: "isMovement", label: "移动技能",
    desc: "is_movement — 施放后角色会移动到目标位置 (突进/冲锋类)",
    type: "boolean", kinds: ["skill"], group: "advanced",
  },
  {
    key: "isMovingZone", label: "移动区域",
    desc: "is_moving_zone — AOE 区域跟随施法者移动 (如旋风斩)",
    type: "boolean", kinds: ["skill"], group: "advanced",
  },
  {
    key: "isKnockback", label: "击退",
    desc: "is_knockback — 命中后将目标击退一格",
    type: "boolean", kinds: ["skill"], group: "advanced",
  },
  {
    key: "isCrime", label: "犯罪行为",
    desc: "is_crime — 在城镇中使用会被视为犯罪",
    type: "boolean", kinds: ["skill"], group: "advanced",
  },
  {
    key: "tags", label: "标签",
    desc: "Tags — 影响解锁时的 offensive/knockback 计数统计",
    type: "multiSelect", kinds: ["skill"], group: "advanced",
    options: [
      { value: "offensive", label: "offensive", desc: "攻击性技能，影响 open_spells_offensive 计数" },
      { value: "knockback", label: "knockback", desc: "击退技能标签" },
    ],
  },
];

// ═══════════════════════════════════════════════════════════════
// Query helpers
// ═══════════════════════════════════════════════════════════════

/** Get all trait fields visible for a given entity kind. */
export function getTraitFieldsForKind(kind: EntityKindValue): readonly TraitFieldDef[] {
  return TRAIT_FIELDS.filter((f) => f.kinds.includes(kind));
}

/** Get visible trait groups (only groups that have at least one visible field). */
export function getTraitGroupsForKind(kind: EntityKindValue): readonly TraitGroup[] {
  const visibleKeys = new Set(getTraitFieldsForKind(kind).map((f) => f.group));
  return TRAIT_GROUPS.filter((g) => visibleKeys.has(g.key));
}
