# Block 设计 Guideline

> SkillForge DSL 词汇表准入规范
>
> Date: 2026-04-12
> Status: DRAFT — 待用户审阅

---

## 0. 设计目标

SkillForge DSL 的目标用户是 **Stoneshard modder** — 理解游戏技能机制、愿意学结构化语言、
但不应该被迫写 GML。

参照系统是 **RPG Maker 事件系统**，不是 Scratch：
- 允许变量、条件分支、循环
- 但每个构件都可以在 **表单 UI** 中配置，不需要手写代码
- 暴露 **领域结构**，隐藏 **实现细节**

---

## 1. 词汇分类法

DSL 由四类构件组成。每类有明确的职责边界：

### Action — "做什么"

一个 Action 是一个 **领域动词**。执行后产生游戏效果（写入状态、造成伤害、施加 buff）。

```
stat.temp("Crit_Chance", 5, 3)   → "提升暴击率5点，持续3回合"
effect.apply("o_b_bleeding", 5)   → "施加流血效果5回合"
damage.deal(target)               → "对目标造成伤害"
cooldown.randomReduce([...])      → "随机减少1个技能冷却"
```

**边界**：
- Action 只做一件事，产生一个可描述的效果
- Action 不返回值 — 如果需要返回值，它应该是 Expr
- Action 不控制流程 — 如果需要分支/循环，用 Block 包裹 Action

### Expr — "是什么"

一个 Expr 是一个 **值查询**。给定当前游戏状态，计算出一个数值/布尔值/字符串。

```
ref("owner.STR")                  → "拥有者的力量值"
binop("*", lit(2.5), ref("_n"))   → "2.5 × n"
buff_count("o_debuff_X", "target") → "目标身上X debuff的数量"
call("max", lit(0), ref("x"))    → "max(0, x)"
```

**边界**：
- Expr 是纯函数 — 不修改状态，不产生副作用
- Expr 可以嵌套组合（binop/call/cond）
- 如果某个概念"读取一个值然后存到变量里"，拆成 Expr（读取） + Action/Block（绑定）

### Block — "怎么组织"

一个 Block 是 **控制流**。它决定 Action 的执行顺序和条件。

```
if (weapon.is("sword")) { ... }   → "如果装备了剑"
foreach_nearby(range) { ... }     → "对附近每个敌人"
foreach_object("o_p_fire") { ... } → "对每个火焰对象"
repeat(3) { ... }                  → "重复3次"
let("_count", lit(0)) { ... }     → "令 _count = 0，在下列步骤中"
```

**边界**：
- Block 本身不产生游戏效果 — 效果来自 body 内的 Action
- Block 可以嵌套（if 内套 foreach 内套 if）
- Block 可以引入作用域（let, foreach_object 的迭代变量）

### Condition — "什么条件"

一个 Condition 是 **布尔判断**。用于 if block 的分支条件。

```
weapon.is("sword")                → "装备了剑？"
chance(25)                        → "25% 概率？"
has.buff("o_b_bleeding", target)  → "目标有流血？"
attack.result("==", "hit")       → "攻击命中了？"
```

**边界**：
- Condition 是 Expr 的特化 — 只返回 bool
- 简单条件用专用 pred（`weapon.is`, `chance`），复杂条件用 `{ pred: "expr", expr: ... }`
- 逻辑组合用 `and` / `or` / `not`，不用 Expr 的 `&&` / `||`

---

## 2. 准入测试

新增任何词汇前，必须通过以下 checklist：

### 2.1 分类测试 — "它属于哪类？"

| 问题 | 如果是 → |
|------|---------|
| 它执行后游戏状态改变了吗？ | **Action** |
| 它计算出一个值但不改状态？ | **Expr** |
| 它控制其他 block 的执行顺序？ | **Block** |
| 它判断一个条件是否成立？ | **Condition** |

如果一个词汇同时跨两类（如 `equip.durabilityRatio` 既读值又存变量），
说明设计有问题 — 拆分它。

### 2.2 表单测试 — "它能用 UI 表单配置吗？"

想象这个词汇在 trigger editor 的 UI 里长什么样。
用户应该只需要：

- ✅ 从**下拉列表**选枚举值（武器类型、目标、对象类型）
- ✅ 在**数字/文本框**输入常量
- ✅ 从**表达式构建器**拖拽值
- ✅ 勾选**可选开关**（true/false）

不应该：

- ❌ **手写变量名字符串**（除非是 StateVar 引用，且有下拉补全）
- ❌ **手写 GML 代码片段**（那是 raw_gml 的工作）
- ❌ **理解 codegen 实现细节**（如 `saveTo` 参数、`_fo_owner` 魔法变量）

### 2.3 一句话测试 — "能用自然语言描述吗？"

写出这个词汇的一句话描述。如果描述里出现了：

- "声明一个变量" → 它是 HOW，不是 WHAT — 考虑用 `let` block 包装
- "然后遍历…然后判断…然后累加" → 它是 HOW 序列 — 考虑提炼为一个 Expr
- "把结果存到 X" → 中间状态泄漏 — 考虑改为返回值的 Expr

但注意：**如果原始游戏逻辑本身就有分支和循环，DSL 里出现分支和循环是正常的。**
不要为了压成"一句话"而制造黑盒。

### 2.4 正交性测试 — "跟现有词汇重叠吗？"

- 检查现有 Action 列表，是否有 verb 已能覆盖此功能
- 检查现有 Expr 列表，是否有节点已能计算此值
- 如果 `weapon.attack({ type: "off" })` 能做到，就不需要 `weapon.offhandAttack`

### 2.5 泛化测试 — "如果参数变了还能用吗？"

用当前设计想象两个变体场景：

- 如果数值从 5 变成表达式 `STR * 2`，参数是 Expr 还是 number？
- 如果目标从 owner 变成 target，有 target 参数吗？
- 如果 modder 要做一个"类似但不完全相同"的技能，这个词汇还够用吗？

如果只适用于一个技能且 Stoneshard 里只出现一次 → OK，标记为特化词汇。
如果只适用于一个技能但模式可能复现 → 需要泛化参数。

---

## 3. 反模式清单

每个反模式附实际案例（来自本项目的设计迭代）。

### 反模式 A：副作用伪装成值查询

```
❌ equip.durabilityRatio action (saveTo: "_dur")
   问题：读取装备耐久比率是值查询，不是副作用
         "saveTo" 把 Expr 的活硬塞给了 Action
   修正：equip_ratio Expr — 返回值，直接用在条件里
```

**诊断法**：如果 Action 带 `saveTo` / `outputVar` / `resultName` 参数，
它实际上是伪装成 Action 的 Expr。

### 反模式 B：实现细节泄漏到 DSL

```
❌ var.set("_fire_count", lit(0))
   问题：用户需要手写变量名、理解 GML var 声明语义
         "_fire_count" 这个名字是 codegen 实现，不是领域概念
   修正：let block — 系统管理变量名和作用域，用户只关心 "令X=值"
```

```
❌ foreach_object body 里用 ref("_fo_owner")
   问题：_fo_owner 是 codegen 注入的魔法变量名
   修正：foreach_object 声明 ownerAs 字段，或 codegen 用固定名、文档说明
```

**诊断法**：如果用户需要知道某个以 `_` 开头的变量名才能正常使用，
说明 codegen 的实现细节泄漏到了 DSL 层。

### 反模式 C：用通用编程概念填领域缺口

```
⚠️ var.set + foreach_object + state.check 组合表达 "统计附近火焰数"
   问题：这三步拼在一起 = 一段 for 循环。用户不是在描述技能，是在编程。
   评估：foreach_object 本身 OK（"对每个火焰对象" 是领域概念），
         但 var.set 作为 action 不合格（"声明变量" 不是领域动词）。
   修正：foreach_object 保留，var.set 改为 let block（有作用域语义）。
```

**诊断法**：如果实现一个技能效果需要 ≥3 个 block 拼接，且中间步骤
无法用领域语言描述（"声明变量" / "累加器+1"），考虑能否提炼为一个 Expr。
但注意：如果原始逻辑本身就有分支判断，拆成 block 序列是合理的。

### 反模式 D：功能重叠

```
❌ weapon.offhandAttack
   问题：weapon.attack({ type: "off" }) 完全覆盖
   修正：删除，用户用 weapon.attack("off")
```

**诊断法**：新 verb 加入前，在现有词汇表里搜索是否有参数化的通用版本已经覆盖。

### 反模式 E：过度黑盒

```
⚠️ cooldown.randomReduce — 硬编码了 shuffle → loop → break 的完整逻辑
   评估：虽然模式只出现一次，但 "随机减少1个CD" 是一句话领域描述 ✅
         如果出现第二用例需要 "随机减2回合" 或 "不break"，再泛化
   结论：暂时可接受，标记为特化
```

**诊断法**：如果一个 verb 的 codegen 超过 15 行但只有 1-2 个参数，
说明大量逻辑被隐藏。问自己：被隐藏的是**领域规程**（可以黑盒）还是**可变策略**（应该参数化）？

---

## 4. 逃生口使用规范

DSL 设计不追求 100% 覆盖。三个逃生口，严格程度递增：

### 4.1 `expr.call` — 轻度逃生

```ts
call("scr_tile_distance", ref("id"), ref("_owner"))
```

- **何时用**：需要调用游戏内置函数，但不值得为它造 Expr 节点
- **表单 UI**：函数名下拉 + 参数列表构建器（可配置）
- **频率**：常见，可接受。datamine 里有几十个 `scr_*` 实用函数

### 4.2 `{ pred: "expr" }` / `{ type: "action", action: { verb: "raw_gml" } }` — 中度逃生

```ts
// Condition 逃生
when({ pred: "expr", expr: binop(">", ref("x"), lit(0)) }, [...])

// Action 逃生（单行 GML）
action({ verb: "raw_gml", code: "audio_stop_all();" })
```

- **何时用**：条件/动作的模式只出现 1-2 次，不值得造专用词汇
- **表单 UI**：表达式构建器 / 代码文本框
- **频率**：偶尔，应记录在 DslEntity 注释中说明原因

### 4.3 `{ type: "raw_gml" }` block — 重度逃生

```ts
{ type: "raw_gml", code: "..." }   // 多行 GML 代码块
```

- **何时用**：逻辑极度特化、一次性、或涉及引擎底层（音效渐出、绘制、粒子）
- **表单 UI**：代码编辑器（有语法高亮）
- **频率**：罕见。如果同一模式出现 ≥2 次，应提炼为 Action/Block

### 逃生口升级路径

```
raw_gml → 出现2次 → 提炼为 Action
                       ↓
expr.call 出现5次 → 提炼为 Expr 节点
                       ↓
多个 block 拼接 → 出现2次 → 提炼为专用 Block
```

---

## 5. 命名规范

### Action verb 命名

```
{领域}.{动词}
```

| 前缀 | 领域 | 例 |
|------|------|-----|
| `stat.` | 属性系统 | `stat.temp`, `stat.boost`, `stat.formula` |
| `effect.` | Buff/Debuff | `effect.apply`, `effect.remove`, `effect.extend` |
| `damage.` | 伤害计算 | `damage.calc`, `damage.deal`, `damage.pure` |
| `cooldown.` | 冷却系统 | `cooldown.category`, `cooldown.reset` |
| `weapon.` | 武器/攻击 | `weapon.attack` |
| `heal.` | 治疗 | `heal.hp`, `heal.mp` |

单词的 verb 不加前缀：`knockback`, `animation`, `sound`, `log`。

### Condition pred 命名

```
{主语}.{判断}
```

| 模式 | 例 |
|------|-----|
| `weapon.is`, `weapon.isRanged` | 武器类型判断 |
| `target.is`, `target.state` | 目标状态判断 |
| `attack.result` | 攻击结果判断 |
| `has.buff` | 持有 buff 判断 |
| `state.check` | StateVar 数值判断 |

### Expr 节点命名

单词或 `snake_case`，以名词为主：

| 名称 | 语义 |
|------|------|
| `lit` | 字面量 |
| `ref` | 引用（路径） |
| `binop` / `unop` | 运算 |
| `call` | 函数调用 |
| `nearby_count` | 附近敌人数 |
| `buff_count` | Buff 实例数 |

### Block type 命名

```
{语义}  或  {领域}.{功能}
```

| 名称 | 语义 |
|------|------|
| `if` | 条件分支 |
| `repeat` | 重复 |
| `foreach_nearby` | 遍历附近单位 |
| `foreach_object` | 遍历对象实例 |
| `let` | 临时值绑定 |
| `spawn` | 生成法术实体 |
| `charge.onTile` | 冲锋格判定（模板） |
| `damage.resolve` | 触发基类伤害处理 |

---

## 6. 待清理项（基于本 Guideline）

依据上述准入测试重新审视当前词汇表：

| 项 | 违反规则 | 改动 | 优先级 |
|----|---------|------|--------|
| `equip.durabilityRatio` | 反模式 A (副作用伪装值查询) | → `equip_ratio` Expr | P0 |
| `var.set` | 反模式 B (实现泄漏) + 反模式 C | → `let` Block | P0 |
| `weapon.offhandAttack` | 反模式 D (功能重叠) | 删除 | P0 |
| `foreach_object._fo_owner` | 反模式 B (魔法变量) | 加 `ownerAs` 字段或固定+文档 | P1 |
| `damage.resolve` 命名 | 语义不明 | 考虑 `inherit` | P2 |
| `nearby_count` Expr NPC 兼容 | 不完备 | codegen 双分支 | P2 |
| `buff_count` 命名 | 语义不精确 | → `buff_instance_count` | P2 |
