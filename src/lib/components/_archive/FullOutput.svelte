<!--
  FullOutput — displays all generated code entries for the entire project.
  Each entry corresponds to one GML event handler across all entities.
-->
<script lang="ts">
  import { getEntities } from "$lib/stores/project.svelte";
  import { generateFullProject, type CodeEntry } from "$lib/codegen/generate-full";

  const entities = $derived(getEntities());
  const entries = $derived(generateFullProject(entities));

  /** Group entries by entity name for display. */
  const grouped = $derived.by(() => {
    const map = new Map<string, CodeEntry[]>();
    for (const e of entries) {
      const list = map.get(e.entityName) ?? [];
      list.push(e);
      map.set(e.entityName, list);
    }
    return [...map.entries()];
  });
</script>

<div class="full-output">
  {#if entries.length === 0}
    <div class="empty-state">
      <div class="empty-icon">📦</div>
      <div class="empty-text">没有可生成的代码 — 给实体添加 handler</div>
    </div>
  {:else}
    <div class="summary">
      {entries.length} code entries · {grouped.length} entities
    </div>
    <div class="entries-scroll">
      {#each grouped as [entityName, entityEntries]}
        <div class="entity-group">
          <div class="entity-header">{entityName}</div>
          {#each entityEntries as entry}
            <div class="entry">
              <div class="entry-name">{entry.name}</div>
              <pre class="entry-code">{entry.code}</pre>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .full-output {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    gap: 8px;
    color: var(--color-text-faint);
  }
  .empty-icon { font-size: 32px; opacity: 0.5; }
  .empty-text { font-size: 12px; }

  .summary {
    padding: 8px 16px;
    font-size: 11px;
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .entries-scroll {
    flex: 1;
    overflow-y: auto;
    padding: 12px 16px;
  }

  .entity-group {
    margin-bottom: 20px;
  }

  .entity-header {
    font-size: 12px;
    font-weight: 600;
    color: var(--color-text-bright);
    font-family: var(--font-mono);
    padding: 4px 0;
    border-bottom: 1px solid var(--color-border-subtle);
    margin-bottom: 8px;
  }

  .entry {
    margin-bottom: 12px;
  }

  .entry-name {
    font-size: 10px;
    font-weight: 500;
    color: var(--color-accent);
    font-family: var(--font-mono);
    padding: 2px 0;
  }

  .entry-code {
    font-size: 11px;
    font-family: var(--font-mono);
    line-height: 1.5;
    color: var(--color-text-default);
    background: var(--color-bg-elevated);
    padding: 8px 12px;
    border-radius: 4px;
    overflow-x: auto;
    margin: 0;
    white-space: pre;
  }
</style>
