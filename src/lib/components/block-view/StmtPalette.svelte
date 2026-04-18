<!--
  StmtPalette — dropdown menu for inserting new statements into handler body.
  Shows available stmt types grouped by category.
-->
<script lang="ts">
  import { STMT_PALETTE, type StmtPaletteItem } from "$lib/editor/stmt-templates";
  import { getMacrosForScope, type MacroDef } from "$lib/macros/registry";
  import type { EntityKindValue } from "$lib/schema/entity";
  import type { GmlStmt, GmlMacroCall } from "$lib/codegen/gml-ast";
  import { HOLE } from "$lib/codegen/gml-ast";

  interface Props {
    kind: EntityKindValue;
    hook: string;
    onInsert: (stmt: GmlStmt) => void;
  }

  let { kind, hook, onInsert }: Props = $props();

  let open = $state(false);

  const macros = $derived(getMacrosForScope(kind, hook));

  function handleInsertStmt(item: StmtPaletteItem) {
    onInsert(item.create());
    open = false;
  }

  function handleInsertMacro(macro: MacroDef) {
    const mc: GmlMacroCall = {
      t: "macro_call",
      macro: macro.id,
      args: buildDefaultArgs(macro),
      children: macro.shape === "container" ? [] : undefined,
    };
    onInsert(mc);
    open = false;
  }

  function buildDefaultArgs(macro: MacroDef): Record<string, unknown> {
    const args: Record<string, unknown> = {};
    for (const p of macro.params) {
      switch (p.slotType) {
        case "expr":
          args[p.key] = HOLE;
          break;
        case "expr_list":
          args[p.key] = [];
          break;
        case "stmt_list":
          args[p.key] = [];
          break;
        case "struct_list":
          args[p.key] = [];
          break;
      }
    }
    return args;
  }

  function handleClickOutside(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (!target.closest(".palette-wrapper")) {
      open = false;
    }
  }

  function togglePalette() {
    open = !open;
  }
</script>

<svelte:window onclick={handleClickOutside} />

<div class="palette-wrapper">
  <button class="add-btn" onclick={togglePalette} title="添加语句">
    <span class="add-icon">+</span>
    <span class="add-label">添加语句</span>
  </button>

  {#if open}
    <div class="palette-dropdown">
      <div class="palette-section">
        <div class="section-label">基础</div>
        {#each STMT_PALETTE.filter((i) => i.category === "basic") as item}
          <button class="palette-item" onclick={() => handleInsertStmt(item)}>
            <span class="item-icon">{item.icon}</span>
            <span class="item-label">{item.label}</span>
          </button>
        {/each}
      </div>

      <div class="palette-section">
        <div class="section-label">控制流</div>
        {#each STMT_PALETTE.filter((i) => i.category === "control") as item}
          <button class="palette-item" onclick={() => handleInsertStmt(item)}>
            <span class="item-icon">{item.icon}</span>
            <span class="item-label">{item.label}</span>
          </button>
        {/each}
      </div>

      <div class="palette-section">
        <div class="section-label">流程控制</div>
        {#each STMT_PALETTE.filter((i) => i.category === "flow") as item}
          <button class="palette-item" onclick={() => handleInsertStmt(item)}>
            <span class="item-icon">{item.icon}</span>
            <span class="item-label">{item.label}</span>
          </button>
        {/each}
      </div>

      {#if macros.length > 0}
        <div class="palette-section">
          <div class="section-label">Macro 语义块</div>
          {#each macros as macro}
            <button class="palette-item" onclick={() => handleInsertMacro(macro)}>
              <span class="item-icon">{macro.icon}</span>
              <span class="item-label">{macro.labelKey}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .palette-wrapper {
    position: relative;
  }

  .add-btn {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 6px 12px;
    background: transparent;
    border: 1px dashed var(--color-border-subtle);
    border-radius: 4px;
    color: var(--color-text-faint);
    font-size: 11px;
    cursor: pointer;
    transition: all 0.15s;
  }
  .add-btn:hover {
    background: var(--color-bg-elevated);
    color: var(--color-text-muted);
    border-color: var(--color-text-faint);
  }
  .add-icon {
    font-size: 14px;
    font-weight: 600;
    line-height: 1;
  }

  .palette-dropdown {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    max-height: 320px;
    overflow-y: auto;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border-subtle);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
    z-index: 100;
    padding: 4px;
  }

  .palette-section {
    padding: 2px 0;
  }
  .palette-section + .palette-section {
    border-top: 1px solid var(--color-border-subtle);
    margin-top: 2px;
    padding-top: 4px;
  }

  .section-label {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-faint);
    padding: 4px 8px 2px;
  }

  .palette-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 8px;
    background: none;
    border: none;
    border-radius: 3px;
    color: var(--color-text-default);
    font-size: 11px;
    cursor: pointer;
    text-align: left;
  }
  .palette-item:hover {
    background: var(--color-bg-inset);
  }
  .item-icon {
    width: 16px;
    text-align: center;
    font-size: 12px;
    color: var(--color-text-muted);
    flex-shrink: 0;
  }
</style>
