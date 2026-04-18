<!--
  ExprPalette — dropdown for filling an expression hole.
  Shows categorized expr types; selecting one calls onInsert.
-->
<script lang="ts">
  import type { GmlExpr } from '$lib/codegen/gml-ast';
  import { HOLE } from '$lib/codegen/gml-ast';

  interface ExprPaletteItem {
    id: string;
    label: string;
    icon: string;
    create: () => GmlExpr;
  }

  const LEAF_ITEMS: ExprPaletteItem[] = [
    { id: 'num', label: '数字', icon: '#', create: () => ({ t: 'num', value: 0 }) },
    { id: 'str', label: '字符串', icon: '"', create: () => ({ t: 'str', value: '' }) },
    { id: 'bool_true', label: 'true', icon: '✓', create: () => ({ t: 'bool', value: true }) },
    { id: 'bool_false', label: 'false', icon: '✗', create: () => ({ t: 'bool', value: false }) },
    { id: 'var', label: '变量', icon: 'x', create: () => ({ t: 'var', name: 'variable' }) },
  ];

  const COMPOUND_ITEMS: ExprPaletteItem[] = [
    { id: 'call', label: '函数调用', icon: 'ƒ', create: () => ({ t: 'call', fn: 'func', args: [] }) },
    { id: 'binary', label: '二元运算', icon: '±', create: () => ({ t: 'binary', op: '+', lhs: HOLE, rhs: HOLE }) },
    { id: 'unary_not', label: '逻辑非 !', icon: '!', create: () => ({ t: 'unary', op: '!', value: HOLE }) },
    { id: 'unary_neg', label: '负号 -', icon: '−', create: () => ({ t: 'unary', op: '-', value: HOLE }) },
  ];

  const ADVANCED_ITEMS: ExprPaletteItem[] = [
    { id: 'ternary', label: '三元 ? :', icon: '?:', create: () => ({ t: 'ternary', cond: HOLE, then: HOLE, else: HOLE }) },
    { id: 'array', label: '数组 [...]', icon: '[]', create: () => ({ t: 'array_init', elements: [] }) },
    { id: 'and', label: '逻辑与 &&', icon: '&&', create: () => ({ t: 'short_circuit', op: '&&', conditions: [HOLE, HOLE] }) },
    { id: 'or', label: '逻辑或 ||', icon: '||', create: () => ({ t: 'short_circuit', op: '||', conditions: [HOLE, HOLE] }) },
  ];

  interface Props {
    onInsert: (expr: GmlExpr) => void;
    onClose: () => void;
    x: number;
    y: number;
  }

  let { onInsert, onClose, x, y }: Props = $props();

  function select(item: ExprPaletteItem) {
    onInsert(item.create());
    onClose();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div class="expr-palette" style="left:{x}px; top:{y}px" onclick={(e) => e.stopPropagation()}>
  <div class="palette-section">
    <div class="section-label">叶子</div>
    {#each LEAF_ITEMS as item}
      <button class="palette-item" onclick={() => select(item)}>
        <span class="item-icon">{item.icon}</span>
        <span class="item-label">{item.label}</span>
      </button>
    {/each}
  </div>

  <div class="palette-section">
    <div class="section-label">复合</div>
    {#each COMPOUND_ITEMS as item}
      <button class="palette-item" onclick={() => select(item)}>
        <span class="item-icon">{item.icon}</span>
        <span class="item-label">{item.label}</span>
      </button>
    {/each}
  </div>

  <div class="palette-section">
    <div class="section-label">高级</div>
    {#each ADVANCED_ITEMS as item}
      <button class="palette-item" onclick={() => select(item)}>
        <span class="item-icon">{item.icon}</span>
        <span class="item-label">{item.label}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .expr-palette {
    position: fixed;
    z-index: 300;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border-subtle);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
    padding: 4px;
    min-width: 160px;
    max-height: 360px;
    overflow-y: auto;
  }

  .palette-section + .palette-section {
    border-top: 1px solid var(--color-border-subtle);
    margin-top: 2px;
    padding-top: 2px;
  }

  .section-label {
    padding: 3px 10px;
    color: var(--color-text-faint);
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .palette-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 4px 10px;
    background: none;
    border: none;
    border-radius: 3px;
    color: var(--color-text-default);
    font-size: 12px;
    cursor: pointer;
    text-align: left;
    white-space: nowrap;
  }
  .palette-item:hover {
    background: var(--color-bg-inset);
  }

  .item-icon {
    width: 16px;
    text-align: center;
    font-size: 12px;
    color: var(--color-text-muted);
    font-family: var(--font-mono);
    flex-shrink: 0;
  }
</style>
