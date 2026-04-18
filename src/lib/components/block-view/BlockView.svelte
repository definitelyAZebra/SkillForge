<!--
  BlockView — renders a sequence of GmlStmt as a vertical list.
  Dispatches each stmt to either StmtCard (simple) or ControlBlock (nesting).
  Appends a stmt hole at the end for adding new statements.
  Each stmt has a hover × delete button.
-->
<script lang="ts">
  import StmtCard from './StmtCard.svelte';
  import ControlBlock from './ControlBlock.svelte';
  import SemanticBlock from './SemanticBlock.svelte';
  import BlockView from './BlockView.svelte';
  import StmtPalette from './StmtPalette.svelte';
  import type { GmlStmt } from '$lib/codegen/gml-ast';
  import type { EntityKindValue } from '$lib/schema/entity';

  /** Control-flow types that get indent bars */
  const CONTROL_TYPES = new Set(['if', 'with', 'for', 'while', 'repeat', 'do_until', 'switch']);

  interface Props {
    stmts: readonly GmlStmt[];
    depth?: number;
    onUpdate?: (newStmts: readonly GmlStmt[]) => void;
    /** Needed for StmtPalette macro scoping */
    kind?: EntityKindValue;
    hook?: string;
  }

  let { stmts, depth = 0, onUpdate, kind = 'skill' as EntityKindValue, hook = '' }: Props = $props();

  // ── Context menu ────────────────────────────────────────────
  let ctxMenu = $state<{ index: number; x: number; y: number } | null>(null);

  function isControl(s: GmlStmt): boolean {
    return CONTROL_TYPES.has(s.t);
  }

  /** Create an onUpdate callback for a specific child stmt */
  function stmtSub(i: number): ((newStmt: GmlStmt) => void) | undefined {
    if (!onUpdate) return undefined;
    return (newStmt: GmlStmt) => onUpdate(stmts.map((s, j) => j === i ? newStmt : s));
  }

  function openMenu(e: MouseEvent, index: number) {
    if (!onUpdate) return;
    e.preventDefault();
    e.stopPropagation();
    ctxMenu = { index, x: e.clientX, y: e.clientY };
  }

  function closeMenu() { ctxMenu = null; }

  // ── Stmt operations ─────────────────────────────────────────

  function deleteStmt(index: number) {
    if (!onUpdate) return;
    onUpdate(stmts.filter((_, i) => i !== index));
  }

  function ctxDeleteStmt() {
    if (!ctxMenu) return;
    deleteStmt(ctxMenu.index);
    ctxMenu = null;
  }

  function moveUp() {
    if (!ctxMenu || !onUpdate || ctxMenu.index <= 0) return;
    const arr = [...stmts];
    const i = ctxMenu.index;
    [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
    onUpdate(arr);
    ctxMenu = null;
  }

  function moveDown() {
    if (!ctxMenu || !onUpdate || ctxMenu.index >= stmts.length - 1) return;
    const arr = [...stmts];
    const i = ctxMenu.index;
    [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
    onUpdate(arr);
    ctxMenu = null;
  }

  function duplicate() {
    if (!ctxMenu || !onUpdate) return;
    const target = structuredClone(stmts[ctxMenu.index]);
    const arr = [...stmts];
    arr.splice(ctxMenu.index + 1, 0, target);
    onUpdate(arr);
    ctxMenu = null;
  }

  function wrapInIf() {
    if (!ctxMenu || !onUpdate) return;
    const target = stmts[ctxMenu.index];
    const wrapped: GmlStmt = {
      t: 'if',
      cond: { t: 'hole' },
      then: { t: 'block', children: [target] },
    };
    onUpdate(stmts.map((s, i) => i === ctxMenu!.index ? wrapped : s));
    ctxMenu = null;
  }

  function wrapInWith() {
    if (!ctxMenu || !onUpdate) return;
    const target = stmts[ctxMenu.index];
    const wrapped: GmlStmt = {
      t: 'with',
      target: { t: 'hole' },
      body: { t: 'block', children: [target] },
    };
    onUpdate(stmts.map((s, i) => i === ctxMenu!.index ? wrapped : s));
    ctxMenu = null;
  }

  // ── Stmt hole: insert from palette ─────────────────────────
  function handleInsertStmt(stmt: GmlStmt) {
    if (!onUpdate) return;
    onUpdate([...stmts, stmt]);
  }
</script>

<svelte:window onclick={closeMenu} />

<div class="block-view" class:root={depth === 0}>
  {#each stmts as stmt, i}
    {#if stmt.t === 'block'}
      <BlockView stmts={stmt.children} {depth} {kind} {hook} onUpdate={onUpdate ? (cs) => onUpdate(stmts.map((s, j) => j === i ? { t: 'block', children: cs } : s)) : undefined} />
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="stmt-slot" oncontextmenu={(e) => openMenu(e, i)}>
        {#if stmt.t === 'macro_call'}
          <SemanticBlock {stmt} {depth} onUpdate={stmtSub(i)} />
        {:else if isControl(stmt)}
          <ControlBlock {stmt} {depth} onUpdate={stmtSub(i)} />
        {:else}
          <StmtCard {stmt} onUpdate={stmtSub(i)} />
        {/if}
        {#if onUpdate}
          <button class="stmt-delete-btn" onclick={(e) => { e.stopPropagation(); deleteStmt(i); }} title="删除">×</button>
        {/if}
      </div>
    {/if}
  {/each}

  <!-- Stmt hole at the end -->
  {#if onUpdate}
    <div class="stmt-hole">
      <StmtPalette {kind} {hook} onInsert={handleInsertStmt} />
    </div>
  {/if}
</div>

{#if ctxMenu}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="ctx-menu" style="position:fixed; left:{ctxMenu.x}px; top:{ctxMenu.y}px" onclick={(e) => e.stopPropagation()}>
    <button class="ctx-item danger" onclick={ctxDeleteStmt}>
      <span class="ctx-icon">🗑</span> 删除
    </button>
    {#if ctxMenu.index > 0}
      <button class="ctx-item" onclick={moveUp}>
        <span class="ctx-icon">↑</span> 上移
      </button>
    {/if}
    {#if ctxMenu.index < stmts.length - 1}
      <button class="ctx-item" onclick={moveDown}>
        <span class="ctx-icon">↓</span> 下移
      </button>
    {/if}
    <button class="ctx-item" onclick={duplicate}>
      <span class="ctx-icon">📋</span> 复制
    </button>
    <div class="ctx-sep"></div>
    <button class="ctx-item" onclick={wrapInIf}>
      <span class="ctx-icon">❓</span> 包裹 if
    </button>
    <button class="ctx-item" onclick={wrapInWith}>
      <span class="ctx-icon">→</span> 包裹 with
    </button>
  </div>
{/if}

<style>
  .block-view {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .block-view.root {
    padding: 12px;
    gap: 3px;
  }

  .stmt-slot {
    position: relative;
  }

  .stmt-slot:hover > .stmt-delete-btn {
    opacity: 1;
  }

  .stmt-delete-btn {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: none;
    background: #c92821;
    color: white;
    font-size: 11px;
    line-height: 1;
    padding: 0;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.1s;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10;
  }
  .stmt-delete-btn:hover {
    background: #e53e3e;
  }

  .stmt-hole {
    margin-top: 4px;
  }

  .ctx-menu {
    z-index: 200;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border-subtle);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
    padding: 4px;
    min-width: 140px;
  }

  .ctx-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 10px;
    background: none;
    border: none;
    border-radius: 3px;
    color: var(--color-text-default);
    font-size: 12px;
    cursor: pointer;
    text-align: left;
    white-space: nowrap;
  }
  .ctx-item:hover {
    background: var(--color-bg-inset);
  }
  .ctx-item.danger:hover {
    background: #5a2020;
    color: #f87171;
  }

  .ctx-icon {
    width: 16px;
    text-align: center;
    font-size: 12px;
    flex-shrink: 0;
  }

  .ctx-sep {
    height: 1px;
    background: var(--color-border-subtle);
    margin: 3px 6px;
  }
</style>
