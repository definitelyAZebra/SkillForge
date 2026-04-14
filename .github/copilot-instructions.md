# SkillForge Copilot Instructions

## Project Overview

**SkillForge** — Stoneshard 技能 GML 对象低代码生成工具。

- **目标**: 从结构化描述生成合法的 Stoneshard GML 技能对象
- **技术栈**: Tauri v2 + Svelte 5 + TypeScript + Zod v4
- **数据来源**: `stoneshard_datamine/output/` (CodeEntries/, skill_trees.json, textloader/skills/ 等)
- **测试**: Vitest, `pnpm test`
- **用户语言**: 中文讨论，代码/注释用英文

## Memory Protocol (CRITICAL)

### 存储规则 — 只用 `/memories/repo/`，不用 session

所有发现和决策都写入 `/memories/repo/skillforge-*.md`。不创建 session 文件。

未完成的研究用 `wip-` 前缀: `skillforge-wip-xxx.md`。结论确认后去掉 `wip-` 前缀。

### 自动触发规则 — 以下情形必须立即写 memory，无需用户提醒

| 触发条件 | 写入位置 |
|---------|---------|
| 确定了文件/目录结构或路径约定 | `skillforge-arch.md` |
| 确定了 GML 生成格式或输出结构 | `skillforge-arch.md` |
| 确定了与 datamine 数据的接口方式 | `skillforge-arch.md` |
| 逆向确认了 GML 调度语义 | 相应的 `skillforge-*-dispatch.md` |
| 踩了坑 / 发现了意外约束 | 相应文件 + user memory |
| 完成了一个可运行的阶段 | `skillforge-status.md` |
| 用户明确说"更新 memory" | 全量更新上述文件 |

### 读取规则 — 开始任何实现工作前

1. 读 `/memories/repo/skillforge-status.md` — **唯一入口点**，包含防线、进度、文件索引
2. 按 status.md 文件索引中标注的分类（ACTIVE / REFERENCE / ARCHIVE）按需读取
3. **不要**一次性读所有 repo memory，只读 status + 当前任务需要的文件

### 防御性检查 — 在声称"找不到" / "不存在" / "需要重新调查"之前

**先搜 `/memories/repo/`**。如果 memory 里有相关内容，直接引用，不要重新研究。
如果不确定 memory 是否覆盖了当前问题，说出来让用户判断，而不是默默重新探索。

### 写入原则

- **宁多勿少**：不确定是否重要时，写
- **立即写**：决策做出的当下写，而不是对话结束后回顾写
- **回复即检查**：向用户回复总结/分析时，如果回复中包含 memory 里没有的归纳或结论，**必须追加写入 memory 再回复**
- **片段即可**：不需要写成完整文档，要点 + 结论足够
- **用中文**写 memory 内容（方便用户审阅）

## Research Discipline (防止 spike 失控)

### 进入研究模式前
- 用一句话写下要回答的问题（写入 repo memory `wip-` 文件的第一行）
- 预估 scope: quick (< 5轮) / deep (5-15轮) / expedition (> 15轮)
- expedition 级别需要用户确认再开始

### 研究中
- **每 5 轮对话主动写 checkpoint** 到当前 `wip-` 文件，不等用户提醒
- 每次发现与初始问题无关的新线索时: **记录但不追踪** — 加到 wip 文件的 "parking lot" 节
- 如果已偏离初始问题 2 层以上 (A→B→C)，**立即报告并让用户决定**是否继续

### 退出研究
- 回答了初始问题 → 写结论到 repo memory (去掉 `wip-`) → 列出 action items → 切回实现
- 回答不了 → 在 wip 文件明确标记 "blocked on X"

### Context 主动管理
- 如果本轮对话已超过 15 轮且 repo memory 没有更新，**主动提醒用户**
- 如果感觉 context 变大（回复变慢/开始遗忘earlier细节），**主动写 checkpoint** 而不是等用户发 context-full prompt

## Tool Use Discipline

- **禁止**无目标地读整个文件，必须先 `grep_search` / `semantic_search` 定位再 `read_file` 读具体行
- **禁止**列出大目录后逐一读取，先明确目标
- datamine 的 `output/CodeEntries/` 有 26000+ GML 文件，**绝对不要** list 或 glob 整个目录

## Related Projects

- `stoneshard_datamine/` — 数据来源，`output/` 下的 JSON 是主要输入
- `mod_generator/` — 参考实现，了解 Stoneshard mod 结构
- `GrinEx/` — 同系列工具，参考命名和架构风格
- `mod_generator/` — 参考实现，了解 Stoneshard mod 结构
- `GrinEx/` — 同系列工具，参考命名和架构风格
