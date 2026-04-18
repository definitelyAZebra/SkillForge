<!--
  SemanticBlock — renders a macro_call AST node as a friendly, localized block.

  Three shapes:
  - "leaf": single card with icon + label + param summary
  - "container": card header + indented child body (like ControlBlock)
  - "handler": full handler card (top-level, generates entire event body)

  Unknown macros fall back to a warning card showing the raw macro id.
-->
<script lang="ts">
  import BlockView from './BlockView.svelte';
  import ExprChip from './ExprChip.svelte';
  import type { GmlMacroCall, GmlStmt, GmlExpr } from '$lib/codegen/gml-ast';
  import { getMacroDef, type MacroDef } from '$lib/macros/registry';
  import { t } from '$lib/i18n';

  interface Props {
    stmt: GmlMacroCall;
    depth?: number;
    onUpdate?: (newStmt: GmlStmt) => void;
  }

  let { stmt, depth = 0, onUpdate }: Props = $props();

  const def = $derived(getMacroDef(stmt.macro));

  /** Check if a value looks like a GmlExpr (has a 't' field). */
  function isExpr(value: unknown): value is GmlExpr {
    return typeof value === 'object' && value !== null && 't' in value;
  }

  /** Format a non-expr value for display (fallback). */
  function formatValue(value: unknown): string {
    if (value === undefined || value === null) return '—';
    if (Array.isArray(value)) return `[${value.length}]`;
    return String(value);
  }

  /** Get visible params (non-empty). */
  function getVisibleParams(macroDef: MacroDef): { key: string; labelKey: string; value: unknown }[] {
    return macroDef.params
      .map((p) => ({ key: p.key, labelKey: p.labelKey, value: stmt.args[p.key] }))
      .filter(({ value }) => value !== undefined);
  }
</script>

{#if def}
  {#if def.shape === 'container'}
    <!-- Container macro: header at top level, children indented with bar -->
    <div class="semantic-block container" style="--block-color: var(--semantic-color, #7c5cbf)">
      <div class="semantic-header" title={t(def.descriptionKey)}>
        <span class="macro-icon">{def.icon}</span>
        <span class="macro-label">{t(def.labelKey)}</span>
        {#each getVisibleParams(def) as { labelKey, value }}
          <span class="param-chip">
            <span class="param-label">{t(labelKey)}:</span>
            {#if isExpr(value)}
              <ExprChip expr={value} />
            {:else}
              <span class="param-value">{formatValue(value)}</span>
            {/if}
          </span>
        {/each}
      </div>
      <!-- Auto-behavior hints (grayed out, shows what the handler does automatically) -->
      {#if def.id === 'chargeHandler'}
        <div class="auto-hint">
          <span class="auto-icon">⚙️</span>
          <span class="auto-text">{t('block.auto_approach')} · {t('block.auto_ui_refresh')}</span>
        </div>
      {/if}
      {#if def.id === 'projectileAttack'}
        <div class="auto-hint">
          <span class="auto-icon">⚙️</span>
          <span class="auto-text">{t('block.auto_atr_calc')}</span>
        </div>
      {/if}
      {#if stmt.children?.length}
        <div class="body-label">{def.id === 'projectileAttack' ? t('block.children_after_attack') : t('block.children')}:</div>
        <div class="body-wrapper">
          <div class="indent-bar" aria-hidden="true"></div>
          <div class="body-section">
            <BlockView stmts={stmt.children} depth={depth + 1} />
          </div>
        </div>
      {/if}
    </div>

  {:else}
    <!-- Leaf / Handler macro: single card row -->
    <div class="semantic-block leaf" class:handler={def.shape === 'handler'} title={t(def.descriptionKey)}>
      {#if def.returnVar}
        <span class="return-var"><span class="kw">var</span> {def.returnVar} =</span>
      {/if}
      <span class="macro-icon">{def.icon}</span>
      <span class="macro-label">{t(def.labelKey)}</span>
      {#if def.params.length === 0}
        <!-- No-param macros show nothing extra -->
      {:else}
        <span class="param-divider">—</span>
        {#each getVisibleParams(def) as { labelKey, value }}
          <span class="param-chip">
            <span class="param-label">{t(labelKey)}:</span>
            {#if isExpr(value)}
              <ExprChip expr={value} />
            {:else if Array.isArray(value)}
              <span class="param-value list-count">{value.length}</span>
            {:else}
              <span class="param-value">{formatValue(value)}</span>
            {/if}
          </span>
        {/each}
      {/if}
    </div>
  {/if}
{:else}
  <!-- Unknown macro fallback -->
  <div class="semantic-block unknown">
    <span class="macro-icon">❓</span>
    <span class="macro-label">{stmt.macro}</span>
    <span class="unknown-hint">(unknown macro)</span>
  </div>
{/if}

<style>
  /* ── Shared ── */
  .semantic-block {
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
  }

  .macro-icon {
    font-size: 14px;
    flex-shrink: 0;
  }

  .macro-label {
    font-weight: 600;
    color: var(--color-text-bright);
    white-space: nowrap;
  }

  /* ── Leaf / Handler card ── */
  .semantic-block.leaf {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 4px;
    background: linear-gradient(135deg, #2d1f4e 0%, var(--color-bg-elevated) 100%);
    border-left: 3px solid #9a79dd;
    min-height: 28px;
    flex-wrap: wrap;
  }

  .semantic-block.leaf:hover {
    background: linear-gradient(135deg, #362560 0%, var(--color-bg-inset) 100%);
  }

  .semantic-block.handler {
    border-left-color: #d1a22e;
    background: linear-gradient(135deg, #2d2617 0%, var(--color-bg-elevated) 100%);
  }

  .semantic-block.handler:hover {
    background: linear-gradient(135deg, #3a3020 0%, var(--color-bg-inset) 100%);
  }

  /* ── Container ── */
  .semantic-block.container {
    display: flex;
    flex-direction: column;
    gap: 2px;
    position: relative;
  }

  .container .body-wrapper {
    display: flex;
    gap: 0;
  }

  .container .indent-bar {
    width: 3px;
    flex-shrink: 0;
    border-radius: 2px;
    background: #9a79dd;
    opacity: 0.7;
    margin-right: 10px;
  }

  .semantic-header {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 4px 8px;
    border-radius: 4px;
    background: linear-gradient(135deg, #2d1f4e 0%, var(--color-bg-surface) 100%);
    min-height: 28px;
    flex-wrap: wrap;
  }

  .body-section {
    padding-left: 2px;
  }

  .body-label {
    font-size: 11px;
    color: var(--color-text-muted);
    padding: 2px 8px 0;
    font-weight: 500;
  }

  .auto-hint {
    display: flex;
    align-items: baseline;
    gap: 4px;
    padding: 2px 8px;
    font-size: 10px;
    color: var(--color-text-faint);
    opacity: 0.7;
  }

  .auto-icon {
    font-size: 10px;
    flex-shrink: 0;
  }

  .auto-text {
    font-style: italic;
  }

  /* ── Params ── */
  .param-divider {
    color: var(--color-text-faint);
  }

  .param-chip {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
  }

  .param-label {
    color: var(--color-text-muted);
    font-size: 11px;
  }

  .param-value {
    color: #4ec9b0;
    font-size: 11px;
  }

  .param-value.list-count {
    color: var(--color-text-muted);
    font-style: italic;
  }

  /* ── Return variable assignment ── */
  .return-var {
    color: var(--color-text-muted);
    font-size: 12px;
    white-space: nowrap;
  }

  .return-var .kw {
    color: #c586c0;
  }

  /* ── Unknown ── */
  .semantic-block.unknown {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 4px;
    background: var(--color-bg-elevated);
    border-left: 3px solid var(--color-danger);
    min-height: 28px;
  }

  .unknown-hint {
    color: var(--color-danger);
    font-style: italic;
    font-size: 11px;
  }
</style>
