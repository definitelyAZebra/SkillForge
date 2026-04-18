<script lang="ts">
  import {
    getEntities,
    getSelection,
    selectEntity,
    addEntity,
    removeEntity,
    KIND_LABELS,
    KIND_PREFIX,
  } from "$lib/stores/project.svelte";
  import { EntityKind } from "$lib/schema/entity";
  import type { EntityKindValue } from "$lib/schema/entity";

  const entities = $derived(getEntities());
  const selection = $derived(getSelection());

  let adding = $state(false);
  let newKind = $state<EntityKindValue>(EntityKind.Aoe);
  let newName = $state("");

  const prefix = $derived(KIND_PREFIX[newKind]);

  function handleAdd() {
    const suffix = newName.trim();
    if (!suffix) return;
    addEntity(newKind, prefix + suffix);
    newName = "";
    adding = false;
    newKind = EntityKind.Aoe;
  }

  function handleCancel() {
    adding = false;
    newName = "";
    newKind = EntityKind.Aoe;
  }

  function handleRemove(e: MouseEvent, idx: number) {
    e.stopPropagation();
    removeEntity(idx);
  }

  function isSelected(idx: number): boolean {
    return !!selection && selection.entityIdx === idx;
  }
</script>

<div class="entity-list">
  <div class="list-header">
    <span class="list-title">Entities</span>
    <button
      class="icon-btn"
      title="添加实体"
      onclick={() => { adding = true; }}
    >+</button>
  </div>

  {#if adding}
    <div class="add-form">
      <select class="kind-select" bind:value={newKind}>
        {#each Object.entries(KIND_LABELS) as [value, label]}
          <option {value}>{label}</option>
        {/each}
      </select>
      <div class="name-field">
        <span class="prefix-label">{prefix}</span>
        <input
          type="text"
          class="name-input"
          placeholder="名称后缀"
          bind:value={newName}
          onkeydown={(e) => { if (e.key === "Enter") handleAdd(); if (e.key === "Escape") handleCancel(); }}
        />
      </div>
      <div class="add-actions">
        <button class="action-btn confirm" onclick={handleAdd}>创建</button>
        <button class="action-btn cancel" onclick={handleCancel}>取消</button>
      </div>
    </div>
  {/if}

  <div class="list-body">
    {#each entities as entity, idx}
      <div
        class="list-item"
        class:selected={isSelected(idx)}
        role="button"
        tabindex="0"
        onclick={() => selectEntity(idx)}
        onkeydown={(e) => { if (e.key === "Enter") selectEntity(idx); }}
      >
        <span class="entity-kind-badge">{entity.kind}</span>
        <span class="entity-name">{entity.objectName}</span>
        <span class="item-actions">
          <button class="icon-btn tiny danger" title="删除" onclick={(e) => handleRemove(e, idx)}>×</button>
        </span>
      </div>
    {/each}

    {#if entities.length === 0 && !adding}
      <div class="empty-hint">无实体 — 点击 + 添加</div>
    {/if}
  </div>
</div>

<style>
  .entity-list {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  .list-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .list-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .list-body {
    flex: 1;
    overflow-y: auto;
    padding: 4px 0;
  }

  .list-item {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 5px 12px;
    background: none;
    color: var(--color-text-default);
    font-size: 12px;
    cursor: pointer;
    transition: background 0.1s;
  }
  .list-item:hover {
    background: var(--color-bg-elevated);
  }
  .list-item.selected {
    background: var(--color-bg-inset);
    color: var(--color-text-bright);
  }

  .entity-name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-size: 11px;
  }

  .entity-kind-badge {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    padding: 1px 4px;
    border-radius: 3px;
    background: var(--color-bg-elevated);
    color: var(--color-text-muted);
    flex-shrink: 0;
  }

  .item-actions {
    display: none;
    gap: 2px;
    margin-left: auto;
    flex-shrink: 0;
  }
  .list-item:hover .item-actions {
    display: flex;
  }

  .icon-btn {
    background: none;
    border: 1px solid var(--color-border-subtle);
    color: var(--color-text-muted);
    border-radius: 3px;
    cursor: pointer;
    font-size: 14px;
    line-height: 1;
    padding: 2px 6px;
    transition: all 0.1s;
  }
  .icon-btn:hover {
    background: var(--color-bg-elevated);
    color: var(--color-text-bright);
  }
  .icon-btn.tiny {
    font-size: 11px;
    padding: 0 4px;
    border: none;
  }
  .icon-btn.tiny.danger:hover {
    color: var(--color-danger);
  }

  .add-form {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--color-border-subtle);
    background: var(--color-bg-elevated);
  }

  .name-field {
    display: flex;
    align-items: center;
    background: var(--color-bg-inset);
    border: 1px solid var(--color-border-subtle);
    border-radius: 3px;
    overflow: hidden;
  }
  .name-field:focus-within {
    border-color: var(--color-accent);
  }

  .prefix-label {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--color-text-faint);
    padding: 4px 0 4px 6px;
    flex-shrink: 0;
    user-select: none;
  }

  .add-actions {
    display: flex;
    gap: 6px;
  }

  .action-btn {
    flex: 1;
    border: none;
    border-radius: 3px;
    font-size: 11px;
    font-weight: 500;
    padding: 4px 0;
    cursor: pointer;
    transition: all 0.1s;
  }
  .action-btn.confirm {
    background: var(--color-accent);
    color: var(--color-bg-app);
  }
  .action-btn.confirm:hover {
    opacity: 0.9;
  }
  .action-btn.cancel {
    background: var(--color-bg-inset);
    color: var(--color-text-muted);
  }
  .action-btn.cancel:hover {
    color: var(--color-text-default);
  }

  .name-input {
    flex: 1;
    background: transparent;
    border: none;
    color: var(--color-text-bright);
    font-family: var(--font-mono);
    font-size: 11px;
    padding: 4px 6px;
    outline: none;
    min-width: 0;
  }

  .kind-select {
    background: var(--color-bg-inset);
    border: 1px solid var(--color-border-subtle);
    border-radius: 3px;
    color: var(--color-text-bright);
    font-size: 11px;
    padding: 3px 4px;
    outline: none;
  }

  .empty-hint {
    padding: 8px 12px;
    font-size: 11px;
    color: var(--color-text-faint);
    font-style: italic;
  }
</style>
