<!--
  ExprChip — recursive inline expression renderer.
  Renders GmlExpr as nested pills / operator chains.
  Supports:
    - Hole rendering (click to open ExprPalette)
    - Inline editing of leaf values (num/str/bool/var)
    - Hover × to delete back to hole
-->
<script lang="ts">
  import type {
    GmlExpr,
    GmlVar,
    GmlBinary,
    GmlUnary,
    GmlCall,
    GmlShortCircuit,
    GmlTernary,
    GmlArrayInit,
    GmlNullish,
  } from '$lib/codegen/gml-ast';
  import { HOLE } from '$lib/codegen/gml-ast';
  import ExprChip from './ExprChip.svelte';
  import ExprPalette from './ExprPalette.svelte';

  interface Props {
    expr: GmlExpr;
    depth?: number;
    onUpdate?: (newExpr: GmlExpr) => void;
  }

  let { expr, depth = 0, onUpdate }: Props = $props();

  // ── Palette state (for holes) ──────────────────────────────
  let palettePos = $state<{ x: number; y: number } | null>(null);

  function openPalette(e: MouseEvent) {
    if (!onUpdate) return;
    e.stopPropagation();
    palettePos = { x: e.clientX, y: e.clientY };
  }

  function closePalette() { palettePos = null; }

  function handlePaletteInsert(newExpr: GmlExpr) {
    if (!onUpdate) return;
    onUpdate(newExpr);
    palettePos = null;
  }

  // ── Inline edit state (for leaf values) ────────────────────
  let editing = $state(false);
  let editValue = $state('');
  let inputEl = $state<HTMLInputElement | null>(null);

  const isLeafEditable = $derived(
    onUpdate != null &&
    (expr.t === 'num' || expr.t === 'str' || expr.t === 'bool' ||
     (expr.t === 'var' && !expr.left && !expr.indices?.length))
  );

  $effect(() => {
    if (editing && inputEl) {
      inputEl.focus();
      inputEl.select();
    }
  });

  function startEdit(e: MouseEvent) {
    if (!isLeafEditable || !onUpdate) return;
    e.stopPropagation();
    if (expr.t === 'bool') {
      onUpdate({ t: 'bool', value: !expr.value });
      return;
    }
    editing = true;
    editValue = expr.t === 'num' ? String(expr.value)
      : expr.t === 'str' ? expr.value
      : expr.t === 'var' ? expr.name : '';
  }

  function commitEdit() {
    if (!onUpdate) { editing = false; return; }
    editing = false;
    switch (expr.t) {
      case 'num': {
        const n = Number(editValue);
        if (!isNaN(n)) onUpdate({ t: 'num', value: n });
        break;
      }
      case 'str':
        onUpdate({ t: 'str', value: editValue });
        break;
      case 'var': {
        const trimmed = editValue.trim();
        if (!trimmed) break;
        // Parse dot notation: "owner.AGL" → nested var chain
        const parts = trimmed.split('.');
        if (parts.length > 1 && parts.every(p => p.length > 0)) {
          let result: GmlExpr = { t: 'var', name: parts[0] };
          for (let i = 1; i < parts.length; i++) {
            result = { t: 'var', name: parts[i], left: result };
          }
          onUpdate(result);
        } else {
          onUpdate({ ...expr, name: trimmed });
        }
        break;
      }
    }
  }

  function cancelEdit() { editing = false; }

  // ── Chain var name editing (for vars with left) ────────────
  let chainEditing = $state(false);
  let chainEditValue = $state('');
  let chainInputEl = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (chainEditing && chainInputEl) {
      chainInputEl.focus();
      chainInputEl.select();
    }
  });

  function startChainEdit(e: MouseEvent) {
    if (!onUpdate || expr.t !== 'var') return;
    e.stopPropagation();
    chainEditing = true;
    chainEditValue = (expr as GmlVar).name;
  }

  function commitChainEdit() {
    if (!onUpdate || expr.t !== 'var') { chainEditing = false; return; }
    chainEditing = false;
    const trimmed = chainEditValue.trim();
    if (trimmed) {
      onUpdate({ ...expr, name: trimmed } as GmlExpr);
    }
  }

  function cancelChainEdit() { chainEditing = false; }

  function handleChainKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); commitChainEdit(); }
    else if (e.key === 'Escape') { cancelChainEdit(); }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
    else if (e.key === 'Escape') { cancelEdit(); }
  }

  // ── Delete → hole ─────────────────────────────────────────
  function deleteToHole(e: MouseEvent) {
    if (!onUpdate) return;
    e.stopPropagation();
    onUpdate(HOLE);
  }

  // ── Sub-expression update helpers ──────────────────────────
  function sub(field: string): ((e: GmlExpr) => void) | undefined {
    if (!onUpdate) return undefined;
    return (e: GmlExpr) => onUpdate({ ...(expr as any), [field]: e });
  }

  function subArr(field: string, index: number): ((e: GmlExpr) => void) | undefined {
    if (!onUpdate) return undefined;
    return (e: GmlExpr) => {
      const arr = [...((expr as any)[field] as readonly GmlExpr[])];
      arr[index] = e;
      onUpdate({ ...(expr as any), [field]: arr });
    };
  }

  // When left is deleted to hole, collapse to simple var
  function subVarLeft(): ((e: GmlExpr) => void) | undefined {
    if (!onUpdate || expr.t !== 'var') return undefined;
    return (e: GmlExpr) => {
      if (e.t === 'hole') {
        const { left, ...rest } = expr as GmlVar;
        onUpdate(rest as GmlExpr);
      } else {
        onUpdate({ ...expr, left: e } as GmlExpr);
      }
    };
  }

  // ── Helpers ────────────────────────────────────────────────
  function isLeaf(e: GmlExpr): boolean {
    switch (e.t) {
      case 'num': case 'str': case 'bool': case 'inst':
      case 'asset': case 'macro': case 'enum':
      case 'predefined': case 'predefined_multi':
      case 'fn_ref': case 'raw_expr':
        return true;
      case 'var':
        return !e.left && !e.indices?.length;
      default:
        return false;
    }
  }

  function leafText(e: GmlExpr): string {
    switch (e.t) {
      case 'num': return String(e.value);
      case 'str': return `"${e.value}"`;
      case 'bool': return e.value ? 'true' : 'false';
      case 'var':
        if (e.scope === 'global') return `global.${e.name}`;
        if (e.scope === 'other') return `other.${e.name}`;
        if (e.scope) return `${e.scope}.${e.name}`;
        return e.name;
      case 'inst': return e.inst;
      case 'asset': return e.name;
      case 'macro': return e.name;
      case 'enum': return `${e.enum}.${e.value}`;
      case 'predefined': case 'predefined_multi': return e.name;
      case 'fn_ref': return `@${e.name}`;
      case 'raw_expr': return e.code;
      default: return '??';
    }
  }

  function opLabel(op: string): string {
    switch (op) {
      case '&&': return 'and';
      case '||': return 'or';
      default: return op;
    }
  }

  const canDelete = $derived(onUpdate != null && expr.t !== 'hole');
</script>

<svelte:window onclick={closePalette} />

{#if expr.t === 'hole'}
  <!-- Hole: clickable placeholder -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <span class="hole" onclick={openPalette}>
    <span class="hole-icon">+</span>
  </span>

{:else if isLeaf(expr)}
  {#if editing}
    <input
      class="chip-input"
      class:chip-str={expr.t === 'str'}
      class:chip-num={expr.t === 'num'}
      bind:this={inputEl}
      bind:value={editValue}
      onblur={commitEdit}
      onkeydown={handleKeydown}
    />
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <span class="chip-wrapper">
      <span
        class="chip leaf"
        class:editable={isLeafEditable}
        class:chip-str={expr.t === 'str'}
        class:chip-num={expr.t === 'num' || expr.t === 'bool'}
        class:chip-asset={expr.t === 'asset' || expr.t === 'macro' || expr.t === 'enum' || expr.t === 'predefined' || expr.t === 'predefined_multi'}
        onclick={isLeafEditable ? startEdit : undefined}
      >{leafText(expr)}</span>
      {#if canDelete}
        <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
      {/if}
    </span>
  {/if}

{:else if expr.t === 'var'}
  <span class="chip-wrapper">
    <span class="chip var-chain">
      {#if expr.left}
        <ExprChip expr={expr.left} depth={depth + 1} onUpdate={subVarLeft()} /><span class="op-dot">.</span>
        {#if chainEditing}
          <input
            class="chip-input chain-input"
            bind:this={chainInputEl}
            bind:value={chainEditValue}
            onblur={commitChainEdit}
            onkeydown={handleChainKeydown}
          />
        {:else}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <span class="chain-name editable" onclick={startChainEdit}>{expr.name}</span>
        {/if}
      {:else}
        {#if expr.scope === 'global'}global.{expr.name}
        {:else if expr.scope === 'other'}other.{expr.name}
        {:else if expr.scope}{expr.scope}.{expr.name}
        {:else}{expr.name}
        {/if}
      {/if}
      {#if expr.indices?.length}
        {#each expr.indices as idx, idxI}
          <span class="bracket">[</span><ExprChip expr={idx} depth={depth + 1} onUpdate={subArr('indices', idxI)} /><span class="bracket">]</span>
        {/each}
      {/if}
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else if expr.t === 'binary'}
  <span class="chip-wrapper">
    <span class="chip compound" class:grouped={expr.group}>
      <ExprChip expr={expr.lhs} depth={depth + 1} onUpdate={sub('lhs')} />
      <span class="op">{opLabel(expr.op)}</span>
      <ExprChip expr={expr.rhs} depth={depth + 1} onUpdate={sub('rhs')} />
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else if expr.t === 'unary'}
  <span class="chip-wrapper">
    <span class="chip compound">
      <span class="op">{expr.op}</span><ExprChip expr={expr.value} depth={depth + 1} onUpdate={sub('value')} />
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else if expr.t === 'call'}
  <span class="chip-wrapper">
    <span class="chip call-chip">
      <span class="fn-name">{expr.fn}</span><span class="paren">(</span>
      {#each expr.args as arg, i}
        {#if i > 0}<span class="comma">,&nbsp;</span>{/if}
        <ExprChip expr={arg} depth={depth + 1} onUpdate={subArr('args', i)} />
      {/each}
      <span class="paren">)</span>
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else if expr.t === 'short_circuit'}
  <span class="chip-wrapper">
    <span class="chip compound" class:grouped={expr.group}>
      {#each expr.conditions as cond, i}
        {#if i > 0}<span class="op">{opLabel(expr.op)}</span>{/if}
        <ExprChip expr={cond} depth={depth + 1} onUpdate={subArr('conditions', i)} />
      {/each}
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else if expr.t === 'ternary'}
  <span class="chip-wrapper">
    <span class="chip compound">
      <ExprChip expr={expr.cond} depth={depth + 1} onUpdate={sub('cond')} />
      <span class="op">?</span>
      <ExprChip expr={expr.then} depth={depth + 1} onUpdate={sub('then')} />
      <span class="op">:</span>
      <ExprChip expr={expr.else} depth={depth + 1} onUpdate={sub('else')} />
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else if expr.t === 'nullish'}
  <span class="chip-wrapper">
    <span class="chip compound">
      <ExprChip expr={expr.lhs} depth={depth + 1} onUpdate={sub('lhs')} />
      <span class="op">??</span>
      <ExprChip expr={expr.rhs} depth={depth + 1} onUpdate={sub('rhs')} />
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else if expr.t === 'array_init'}
  <span class="chip-wrapper">
    <span class="chip array-chip">
      <span class="bracket">[</span>
      {#each expr.elements as el, i}
        {#if i > 0}<span class="comma">,&nbsp;</span>{/if}
        <ExprChip expr={el} depth={depth + 1} onUpdate={subArr('elements', i)} />
      {/each}
      <span class="bracket">]</span>
    </span>
    {#if canDelete}
      <button class="delete-btn" onclick={deleteToHole} title="删除">×</button>
    {/if}
  </span>

{:else}
  <span class="chip unknown">{expr.t}</span>
{/if}

{#if palettePos}
  <ExprPalette x={palettePos.x} y={palettePos.y} onInsert={handlePaletteInsert} onClose={closePalette} />
{/if}

<style>
  .chip {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.4;
    white-space: nowrap;
  }

  .chip-wrapper {
    display: inline-flex;
    align-items: baseline;
    position: relative;
  }

  .chip-wrapper:hover > .delete-btn {
    opacity: 1;
  }

  .delete-btn {
    position: absolute;
    top: -6px;
    right: -6px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: none;
    background: #c92821;
    color: white;
    font-size: 10px;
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
  .delete-btn:hover {
    background: #e53e3e;
  }

  .hole {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 28px;
    height: 20px;
    padding: 0 6px;
    border: 1.5px dashed var(--color-text-faint);
    border-radius: 4px;
    color: var(--color-text-faint);
    font-family: var(--font-mono);
    font-size: 12px;
    cursor: pointer;
    transition: all 0.15s;
    background: transparent;
  }
  .hole:hover {
    border-color: var(--color-accent);
    color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }
  .hole-icon {
    font-weight: 600;
    font-size: 13px;
    line-height: 1;
  }

  .leaf {
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--color-bg-inset);
    color: var(--color-text-default);
  }

  .chip-str { color: #ce9178; }
  .chip-num { color: #b5cea8; }
  .chip-asset { color: #4ec9b0; }

  .var-chain {
    color: var(--color-text-bright);
  }

  .compound {
    gap: 4px;
  }
  .compound.grouped {
    padding: 0 2px;
  }

  .op {
    color: var(--color-text-muted);
    font-size: 11px;
    font-weight: 500;
  }

  .op-dot {
    color: var(--color-text-faint);
  }

  .call-chip {
    color: var(--color-text-default);
  }
  .fn-name {
    color: #dcdcaa;
    font-weight: 500;
  }
  .paren, .bracket {
    color: var(--color-text-faint);
  }
  .comma {
    color: var(--color-text-faint);
  }

  .array-chip {
    color: var(--color-text-default);
  }

  .unknown {
    padding: 1px 6px;
    border-radius: 4px;
    background: #5a2020;
    color: var(--color-danger);
    font-style: italic;
  }

  .editable {
    cursor: pointer;
    transition: outline 0.1s;
  }
  .editable:hover {
    outline: 1px solid var(--color-text-faint);
    outline-offset: 1px;
  }

  .chip-input {
    font-family: var(--font-mono);
    font-size: 12px;
    padding: 1px 6px;
    border-radius: 4px;
    border: 1px solid var(--color-accent);
    background: var(--color-bg-inset);
    color: var(--color-text-bright);
    outline: none;
    min-width: 30px;
    max-width: 160px;
    line-height: 1.4;
  }
  .chip-input.chip-str { color: #ce9178; }
  .chip-input.chip-num { color: #b5cea8; }

  .chain-name {
    padding: 0 2px;
    border-radius: 2px;
  }
  .chain-input {
    max-width: 100px;
  }
</style>
