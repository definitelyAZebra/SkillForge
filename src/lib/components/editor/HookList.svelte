<script lang="ts">
  import { getHooksForKind, resolveGmlEvent, requiresComposition } from "$lib/schema/hooks";
  import {
    getSelectedEntity,
    addHandler,
    removeHandler,
    selectHandler,
    getSelection,
  } from "$lib/stores/project.svelte";
  import type { HookDef } from "$lib/schema/hooks";

  let { entityIdx }: { entityIdx: number } = $props();

  const entity = $derived(getSelectedEntity());
  const selection = $derived(getSelection());

  const availableHooks = $derived(entity ? getHooksForKind(entity.kind) : []);
  const activeHooks = $derived(new Set(entity?.handlers.map((h) => h.hook) ?? []));

  function handleClickHook(hook: string) {
    // Navigate to hook — auto-create handler if not yet added
    if (!activeHooks.has(hook)) {
      addHandler(entityIdx, hook);
    } else {
      selectHandler(entityIdx, hook);
    }
  }

  function handleRemoveHook(e: MouseEvent, hook: string) {
    e.stopPropagation();
    removeHandler(entityIdx, hook);
  }

  function isHandlerSelected(hook: string): boolean {
    return (
      selection?.type === "handler" &&
      selection.entityIdx === entityIdx &&
      selection.hook === hook
    );
  }

  function hookDescription(def: HookDef): string {
    const gmlEvent = entity ? resolveGmlEvent(def.hook, entity.kind) : undefined;
    const comp = entity ? requiresComposition(def.hook, entity.kind) : undefined;
    const parts: string[] = [];
    if (gmlEvent) parts.push(gmlEvent);
    parts.push(def.dispatch);
    if (comp) parts.push(`via ${comp}`);
    return parts.join(" · ");
  }

  function stmtCount(hook: string): number {
    return entity?.handlers.find((h) => h.hook === hook)?.body.length ?? 0;
  }
</script>

<div class="section">
  <div class="section-header">事件 Hook</div>

  {#if availableHooks.length === 0}
    <div class="empty-hint">该类型没有可用 Hook</div>
  {:else}
    <div class="hook-list">
      {#each availableHooks as def}
        {@const active = activeHooks.has(def.hook)}
        {@const selected = isHandlerSelected(def.hook)}
        <div
          class="hook-row"
          class:active
          class:selected
          role="button"
          tabindex="0"
          onclick={() => handleClickHook(def.hook)}
          onkeydown={(e) => { if (e.key === "Enter") handleClickHook(def.hook); }}
        >
          <div class="hook-info">
            <span class="hook-name">{def.hook}</span>
            <span class="hook-desc">{hookDescription(def)}</span>
          </div>
          {#if active}
            <span class="hook-body-hint">
              {stmtCount(def.hook)} stmt
            </span>
            <button
              class="hook-remove"
              title="移除 handler"
              onclick={(e) => handleRemoveHook(e, def.hook)}
            >×</button>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .section {
    padding: 12px 16px;
    border-bottom: 1px solid var(--color-border-subtle);
  }

  .section-header {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
    margin-bottom: 10px;
  }

  .hook-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .hook-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    border-radius: 4px;
    cursor: pointer;
    transition: background 0.1s;
  }
  .hook-row:hover {
    background: var(--color-bg-elevated);
  }
  .hook-row.selected {
    background: var(--color-bg-inset);
    border-left: 2px solid var(--color-accent);
    padding-left: 6px;
  }

  .hook-info {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1;
    min-width: 0;
  }

  .hook-name {
    font-size: 12px;
    color: var(--color-text-default);
    font-family: var(--font-mono);
  }
  .hook-row.active .hook-name {
    color: var(--color-text-bright);
  }
  .hook-row.selected .hook-name {
    color: var(--color-accent);
  }

  .hook-desc {
    font-size: 10px;
    color: var(--color-text-faint);
  }

  .hook-body-hint {
    font-size: 10px;
    color: var(--color-text-faint);
    flex-shrink: 0;
    padding: 1px 5px;
    background: var(--color-bg-elevated);
    border-radius: 3px;
  }

  .hook-remove {
    display: none;
    background: none;
    border: none;
    color: var(--color-text-faint);
    font-size: 12px;
    cursor: pointer;
    padding: 0 2px;
    border-radius: 3px;
    flex-shrink: 0;
  }
  .hook-row:hover .hook-remove {
    display: block;
  }
  .hook-remove:hover {
    color: var(--color-danger);
  }

  .empty-hint {
    font-size: 11px;
    color: var(--color-text-faint);
    font-style: italic;
  }
</style>
