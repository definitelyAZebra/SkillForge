<script lang="ts">
  import type { Entity } from "$lib/schema/entity";
  import { generateFullProject, type CodeEntry } from "$lib/codegen/generate-full";
  import { selectHandler } from "$lib/stores/project.svelte";

  interface Props {
    entity: Entity;
    entityIdx: number;
  }
  let { entity, entityIdx }: Props = $props();

  // Generate all code entries for this single entity
  const entries = $derived(generateFullProject([entity]));

  // Selected event index within the list
  let selectedIdx = $state(0);

  // Reset selection when entity changes
  let lastEntityName = "";
  $effect(() => {
    const name = entity.objectName;
    if (name !== lastEntityName) {
      selectedIdx = 0;
      lastEntityName = name;
    }
  });

  const selectedEntry = $derived(entries[selectedIdx] ?? null);

  // Map entry back to a hook name (if it came from a handler, not form-generated)
  function findHookForEntry(entry: CodeEntry): string | null {
    const handler = entity.handlers.find((h) => {
      // Match by event suffix
      return entry.name.endsWith(`_${entry.event}`) && entry.event !== "Create_0";
    });
    // For hook-driven events, the handler's hook is navigable
    if (handler) return handler.hook;
    // Check if it's a hook event by looking at the entity handlers
    for (const h of entity.handlers) {
      // Simple heuristic: entry event matches resolved hook event
      if (entry.entityName === entity.objectName) {
        return h.hook;
      }
    }
    return null;
  }

  function handleEditClick(entry: CodeEntry) {
    // Find the corresponding handler for this entry
    for (const h of entity.handlers) {
      // If this entry is for the main entity and came from a hook
      if (entry.entityName === entity.objectName && entry.event !== "Create_0") {
        selectHandler(entityIdx, h.hook);
        return;
      }
    }
  }
</script>

<div class="overview-wrap">
  <!-- Event list sidebar -->
  <div class="event-list">
    <div class="event-list-header">Events</div>
    {#each entries as entry, idx}
      <button
        class="event-item"
        class:active={idx === selectedIdx}
        onclick={() => { selectedIdx = idx; }}
      >
        <span class="event-entity">{entry.entityName === entity.objectName ? "" : entry.entityName.replace(entity.objectName, "…")}</span>
        <span class="event-name">{entry.event}</span>
        {#if entry.entityName !== entity.objectName}
          <span class="event-badge">auto</span>
        {/if}
      </button>
    {/each}

    {#if entries.length === 0}
      <div class="event-empty">No code entries</div>
    {/if}
  </div>

  <!-- Selected event GML -->
  <div class="event-code">
    {#if selectedEntry}
      <div class="code-header">
        <span class="code-name">{selectedEntry.name}</span>
        {#if selectedEntry.entityName === entity.objectName && selectedEntry.event !== "Create_0" && entity.handlers.length > 0}
          <button class="edit-btn" onclick={() => handleEditClick(selectedEntry)}>
            ✏️ Edit in Block Editor
          </button>
        {/if}
      </div>
      <div class="code-scroll">
        <pre class="code-block">{selectedEntry.code}</pre>
      </div>
    {:else}
      <div class="code-empty">Select an event to view GML</div>
    {/if}
  </div>
</div>

<style>
  .overview-wrap {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  /* ── Event list ── */

  .event-list {
    width: 180px;
    flex-shrink: 0;
    border-right: 1px solid var(--color-border-subtle);
    overflow-y: auto;
    background: var(--color-bg-surface);
  }

  .event-list-header {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-faint);
    padding: 8px 12px 4px;
  }

  .event-item {
    display: flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    background: none;
    border: none;
    padding: 6px 12px;
    cursor: pointer;
    text-align: left;
    font-size: 11px;
    color: var(--color-text-muted);
    transition: all 0.1s;
  }
  .event-item:hover {
    background: var(--color-bg-elevated);
    color: var(--color-text-default);
  }
  .event-item.active {
    background: var(--color-bg-elevated);
    color: var(--color-text-bright);
    border-left: 2px solid var(--color-accent);
    padding-left: 10px;
  }

  .event-entity {
    font-family: var(--font-mono);
    font-size: 9px;
    color: var(--color-text-faint);
  }

  .event-name {
    font-family: var(--font-mono);
  }

  .event-badge {
    font-size: 8px;
    font-weight: 600;
    text-transform: uppercase;
    padding: 0 4px;
    border-radius: 2px;
    background: var(--color-bg-inset);
    color: var(--color-text-faint);
    margin-left: auto;
  }

  .event-empty {
    padding: 16px 12px;
    font-size: 11px;
    color: var(--color-text-faint);
  }

  /* ── Code view ── */

  .event-code {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .code-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .code-name {
    font-size: 11px;
    font-family: var(--font-mono);
    color: var(--color-text-muted);
  }

  .edit-btn {
    margin-left: auto;
    background: none;
    border: 1px solid var(--color-accent);
    color: var(--color-accent);
    font-size: 10px;
    padding: 2px 8px;
    border-radius: 3px;
    cursor: pointer;
    transition: all 0.1s;
  }
  .edit-btn:hover {
    background: color-mix(in srgb, var(--color-accent) 15%, transparent);
  }

  .code-scroll {
    flex: 1;
    overflow: auto;
    padding: 12px 16px;
  }

  .code-block {
    margin: 0;
    font-size: 11px;
    line-height: 1.5;
    font-family: var(--font-mono);
    color: var(--color-text-default);
    white-space: pre;
  }

  .code-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    font-size: 12px;
    color: var(--color-text-faint);
  }
</style>
