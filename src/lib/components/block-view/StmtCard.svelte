<!--
  StmtCard — renders a single non-control-flow statement as a card row.
  Handles: assign, compound, prefix, postfix, call (as stmt), exit, break,
  continue, return, var_decl, var_block, raw, and bare expressions-as-stmt.
-->
<script lang="ts">
  import ExprChip from './ExprChip.svelte';
  import type { GmlStmt, GmlExpr } from '$lib/codegen/gml-ast';

  interface Props {
    stmt: GmlStmt;
    onUpdate?: (newStmt: GmlStmt) => void;
  }

  let { stmt, onUpdate }: Props = $props();

  /** Create an ExprChip onUpdate callback for a named field */
  function exprSub(field: string): ((e: GmlExpr) => void) | undefined {
    if (!onUpdate) return undefined;
    return (e: GmlExpr) => onUpdate({ ...(stmt as any), [field]: e });
  }

  /** Type guard: does this stmt have an expression type marker? */
  function isExprStmt(s: GmlStmt): s is GmlExpr {
    const exprTypes = new Set([
      'num', 'str', 'bool', 'var', 'inst', 'binary', 'unary',
      'ternary', 'short_circuit', 'asset', 'nullish', 'predefined',
      'predefined_multi', 'macro', 'enum', 'array_init', 'fn_ref', 'raw_expr',
      'hole',
    ]);
    // 'call' is shared between stmt and expr — treat it as expr-as-stmt when
    // it appears directly as a StmtCard (it was in a block.children)
    return exprTypes.has(s.t) || s.t === 'call';
  }

  function compoundOpStr(op: string): string {
    return `${op}=`;
  }
</script>

<div class="stmt-card">
  {#if stmt.t === 'assign'}
    <span class="kw">{stmt.local ? 'var ' : ''}</span>
    <ExprChip expr={stmt.lhs} onUpdate={exprSub('lhs')} />
    <span class="op">=</span>
    <ExprChip expr={stmt.rhs} onUpdate={exprSub('rhs')} />

  {:else if stmt.t === 'compound'}
    <ExprChip expr={stmt.lhs} onUpdate={exprSub('lhs')} />
    <span class="op">{compoundOpStr(stmt.op)}</span>
    <ExprChip expr={stmt.rhs} onUpdate={exprSub('rhs')} />

  {:else if stmt.t === 'prefix'}
    <span class="op">{stmt.op}</span><ExprChip expr={stmt.target} onUpdate={exprSub('target')} />

  {:else if stmt.t === 'postfix'}
    <ExprChip expr={stmt.target} onUpdate={exprSub('target')} /><span class="op">{stmt.op}</span>

  {:else if stmt.t === 'exit'}
    <span class="kw flow">exit</span>

  {:else if stmt.t === 'break'}
    <span class="kw flow">break</span>

  {:else if stmt.t === 'continue'}
    <span class="kw flow">continue</span>

  {:else if stmt.t === 'return'}
    <span class="kw flow">return</span>
    {#if stmt.value}
      <ExprChip expr={stmt.value} onUpdate={exprSub('value')} />
    {/if}

  {:else if stmt.t === 'var_decl'}
    <span class="kw">var</span>
    <span class="var-names">{stmt.names.join(', ')}</span>

  {:else if stmt.t === 'var_block'}
    <span class="kw dim">var_block</span>

  {:else if stmt.t === 'raw'}
    <span class="raw">{(stmt as any).text ?? 'raw'}</span>

  {:else if isExprStmt(stmt)}
    <ExprChip expr={stmt as GmlExpr} onUpdate={onUpdate ? (e) => onUpdate(e) : undefined} />

  {:else}
    <span class="unknown">⟨{stmt.t}⟩</span>
  {/if}
</div>

<style>
  .stmt-card {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 3px 10px;
    border-radius: 4px;
    background: var(--color-bg-elevated);
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
    min-height: 24px;
    flex-wrap: wrap;
  }

  .stmt-card:hover {
    background: var(--color-bg-inset);
  }

  .kw {
    color: #569cd6;
    font-weight: 600;
  }
  .kw.flow {
    color: #c586c0;
  }
  .kw.dim {
    color: var(--color-text-faint);
  }

  .op {
    color: var(--color-text-muted);
    font-weight: 500;
  }

  .var-names {
    color: var(--color-text-bright);
  }

  .raw {
    color: var(--color-text-faint);
    font-style: italic;
  }

  .unknown {
    color: var(--color-danger);
    font-style: italic;
  }
</style>
