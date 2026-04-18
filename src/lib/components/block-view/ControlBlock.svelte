<!--
  ControlBlock — renders control flow statements (if, with, for, while, etc.)
  with colored indent bars to show nesting level.

  Visual: colored vertical bar on the left, header row, indented body.
-->
<script lang="ts">
  import ExprChip from './ExprChip.svelte';
  import StmtCard from './StmtCard.svelte';
  import BlockView from './BlockView.svelte';
  import type { GmlStmt, GmlExpr, GmlIf, GmlWith, GmlFor, GmlWhile, GmlRepeat, GmlDoUntil, GmlSwitch } from '$lib/codegen/gml-ast';

  /** Colors for each control type — cycle through for deeply nested */
  const BAR_COLORS: Record<string, string> = {
    if: '#7c5cbf',       // purple
    with: '#c07028',     // orange
    for: '#3a9a5c',      // green
    while: '#3a9a5c',    // green (same family as for)
    repeat: '#3a9a5c',   // green
    do_until: '#3a9a5c', // green
    switch: '#5a7abf',   // blue
  };

  interface Props {
    stmt: GmlIf | GmlWith | GmlFor | GmlWhile | GmlRepeat | GmlDoUntil | GmlSwitch;
    depth?: number;
    onUpdate?: (newStmt: GmlStmt) => void;
  }

  let { stmt, depth = 0, onUpdate }: Props = $props();

  /** Create callback for updating an expression field */
  function exprSub(field: string): ((e: GmlExpr) => void) | undefined {
    if (!onUpdate) return undefined;
    return (e: GmlExpr) => onUpdate({ ...(stmt as any), [field]: e });
  }

  /** Create callback for updating a body block's children */
  function bodySub(field: string): ((stmts: readonly GmlStmt[]) => void) | undefined {
    if (!onUpdate) return undefined;
    return (stmts: readonly GmlStmt[]) => onUpdate({ ...(stmt as any), [field]: { t: 'block', children: stmts } });
  }

  const barColor = $derived(BAR_COLORS[stmt.t] ?? '#888');
</script>

<div class="control-block" style="--bar-color: {barColor}">
  <!-- Header at parent level (NOT indented) -->
  {#if stmt.t === 'if'}
    <div class="control-header">
      <span class="kw kw-if">if</span>
      <ExprChip expr={stmt.cond} onUpdate={exprSub('cond')} />
    </div>
    <!-- THEN body (indented under bar) -->
    <div class="indented-body">
      <div class="indent-bar" aria-hidden="true"></div>
      <div class="body-content">
        <BlockView stmts={stmt.then.children} depth={depth + 1} onUpdate={bodySub('then')} />
      </div>
    </div>
    <!-- ELSE -->
    {#if stmt.else}
      <div class="control-header else-header">
        <span class="kw kw-else">else</span>
      </div>
      <div class="indented-body">
        <div class="indent-bar" aria-hidden="true"></div>
        <div class="body-content">
          <BlockView stmts={stmt.else.children} depth={depth + 1} onUpdate={bodySub('else')} />
        </div>
      </div>
    {/if}

  {:else if stmt.t === 'with'}
    <div class="control-header">
      <span class="kw kw-with">with</span>
      <ExprChip expr={stmt.target} onUpdate={exprSub('target')} />
    </div>
    <div class="indented-body">
      <div class="indent-bar" aria-hidden="true"></div>
      <div class="body-content">
        <BlockView stmts={stmt.body.children} depth={depth + 1} onUpdate={bodySub('body')} />
      </div>
    </div>

  {:else if stmt.t === 'for'}
    <div class="control-header">
      <span class="kw kw-for">for</span>
      <span class="for-parts">
        {#if stmt.init}
          <span class="for-part"><StmtCard stmt={stmt.init} onUpdate={onUpdate ? (s) => onUpdate({...stmt, init: s}) : undefined} /></span>
        {/if}
        <span class="for-sep">;</span>
        {#if stmt.cond}
          <ExprChip expr={stmt.cond} onUpdate={exprSub('cond')} />
        {/if}
        <span class="for-sep">;</span>
        {#if stmt.step?.children?.length}
          <span class="for-part"><StmtCard stmt={stmt.step.children[0]} onUpdate={onUpdate ? (s) => onUpdate({...stmt, step: { t: 'block', children: [s] }}) : undefined} /></span>
        {/if}
      </span>
    </div>
    <div class="indented-body">
      <div class="indent-bar" aria-hidden="true"></div>
      <div class="body-content">
        <BlockView stmts={stmt.body.children} depth={depth + 1} onUpdate={bodySub('body')} />
      </div>
    </div>

  {:else if stmt.t === 'while'}
    <div class="control-header">
      <span class="kw kw-while">while</span>
      <ExprChip expr={stmt.cond} onUpdate={exprSub('cond')} />
    </div>
    <div class="indented-body">
      <div class="indent-bar" aria-hidden="true"></div>
      <div class="body-content">
        <BlockView stmts={stmt.body.children} depth={depth + 1} onUpdate={bodySub('body')} />
      </div>
    </div>

  {:else if stmt.t === 'repeat'}
    <div class="control-header">
      <span class="kw kw-repeat">repeat</span>
      <ExprChip expr={stmt.count} onUpdate={exprSub('count')} />
    </div>
    <div class="indented-body">
      <div class="indent-bar" aria-hidden="true"></div>
      <div class="body-content">
        <BlockView stmts={stmt.body.children} depth={depth + 1} onUpdate={bodySub('body')} />
      </div>
    </div>

  {:else if stmt.t === 'do_until'}
    <div class="control-header">
      <span class="kw kw-do">do</span>
    </div>
    <div class="indented-body">
      <div class="indent-bar" aria-hidden="true"></div>
      <div class="body-content">
        <BlockView stmts={stmt.body.children} depth={depth + 1} onUpdate={bodySub('body')} />
      </div>
    </div>
    <div class="control-header">
      <span class="kw kw-until">until</span>
      <ExprChip expr={stmt.cond} onUpdate={exprSub('cond')} />
    </div>

  {:else if stmt.t === 'switch'}
    <div class="control-header">
      <span class="kw kw-switch">switch</span>
      <ExprChip expr={stmt.expr} onUpdate={exprSub('expr')} />
    </div>
    {#each stmt.cases as c, ci}
      <div class="case-header">
        {#if c.default}
          <span class="kw kw-case">default:</span>
        {:else if c.value}
          <span class="kw kw-case">case</span>
          <ExprChip expr={c.value} onUpdate={onUpdate ? (e) => onUpdate({...stmt, cases: stmt.cases.map((cc, j) => j === ci ? {...cc, value: e} : cc)}) : undefined} /><span class="colon">:</span>
        {/if}
      </div>
      <div class="indented-body case-body">
        <div class="indent-bar" aria-hidden="true"></div>
        <div class="body-content">
          <BlockView stmts={c.body} depth={depth + 1} onUpdate={onUpdate ? (ss: readonly GmlStmt[]) => onUpdate({...stmt, cases: stmt.cases.map((cc, j) => j === ci ? {...cc, body: ss} : cc)}) : undefined} />
        </div>
      </div>
    {/each}
  {/if}
</div>

<style>
  .control-block {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  /* Header stays at parent indentation level */
  .control-header {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 3px 8px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--bar-color) 12%, var(--color-bg-surface));
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
    min-height: 24px;
    flex-wrap: wrap;
  }

  .else-header {
    margin-top: 2px;
  }

  /* Body is indented under the colored bar */
  .indented-body {
    display: flex;
    gap: 0;
    margin-left: 4px;
  }

  .indent-bar {
    width: 3px;
    flex-shrink: 0;
    border-radius: 2px;
    background: var(--bar-color);
    opacity: 0.7;
    margin-right: 10px;
  }

  .body-content {
    flex: 1;
    min-width: 0;
  }

  .case-header {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 2px 8px;
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .kw {
    font-weight: 600;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .kw-if, .kw-else { color: #c586c0; }
  .kw-with { color: #ce9178; }
  .kw-for, .kw-while, .kw-repeat { color: #6a9955; }
  .kw-do, .kw-until { color: #6a9955; }
  .kw-switch, .kw-case { color: #569cd6; }

  .for-parts {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
  }
  .for-sep {
    color: var(--color-text-faint);
  }
  .for-part {
    display: inline-flex;
  }
  /* Override nested StmtCard background inside for-header */
  .for-part :global(.stmt-card) {
    background: transparent;
    padding: 0;
    min-height: auto;
  }

  .colon {
    color: var(--color-text-faint);
  }
</style>
