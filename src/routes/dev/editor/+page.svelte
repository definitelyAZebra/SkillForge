<script lang="ts">
  import { onMount } from "svelte";
  import { ObjectBrowser, EntityEditor, TreeCanvas } from "$lib/components/editor";
  import GmlOverview from "$lib/components/editor/GmlOverview.svelte";
  import { BlockView } from "$lib/components/block-view";
  import {
    getSelection,
    getSelectedEntity,
    getSelectedTree,
    selectEntity,
    addEntity,
    getEntities,
    loadEntities,
    getProjectSnapshot,
    updateHandlerBody,
  } from "$lib/stores/project.svelte";
  import { generateCsx } from "$lib/codegen/generate-csx";
  import { SkillForgeFileSchema } from "$lib/schema";
  import type { GmlStmt } from "$lib/codegen/gml-ast";
  import type { Entity, SkillTree } from "$lib/schema";

  const STORAGE_KEY = "skillforge:dev-project";

  const selection = $derived(getSelection());
  const entity = $derived(getSelectedEntity());
  const tree = $derived(getSelectedTree());

  // CSX preview mode (project-level, independent of selection)
  let csxMode = $state(false);
  const csxScript = $derived(csxMode ? generateCsx(getEntities()) : "");

  // When a handler is selected, show its body in the block view
  const handlerBody = $derived.by(() => {
    if (selection?.type !== "handler" || !entity) return null;
    const handler = entity.handlers.find((h) => h.hook === selection.hook);
    return handler?.body ?? null;
  });

  const selectedHookName = $derived(
    selection?.type === "handler" ? selection.hook : null
  );

  // Entity index for drill-down back navigation
  const entityIdx = $derived(
    selection && selection.type !== "tree" ? selection.entityIdx : -1
  );

  function handleBodyUpdate(newStmts: readonly GmlStmt[]) {
    if (selection?.type !== "handler") return;
    updateHandlerBody(selection.entityIdx, selection.hook, newStmts);
  }

  function handleBackToEntity() {
    if (entityIdx >= 0) {
      selectEntity(entityIdx);
    }
  }

  // ── Persistence ──────────────────────────────────────────────

  onMount(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const result = SkillForgeFileSchema.safeParse(parsed);
        if (result.success) {
          loadEntities(result.data.entities as Entity[], result.data.skillTrees as SkillTree[] | undefined);
          return;
        }
      } catch { /* ignore corrupt data */ }
    }
    // Fallback: seed with demo entities
    if (getEntities().length === 0) {
      addEntity("skill", "o_skill_whirlwind");
      addEntity("birth", "o_whirlwind_birth");
      addEntity("aoe", "o_whirlwind_aoe");
      addEntity("buff", "o_b_whirlwind");
      addEntity("passive", "o_pass_skill_sharpened_edge");
    }
  });

  // Auto-save to localStorage
  $effect(() => {
    const snapshot = getProjectSnapshot();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  });

  function downloadProject() {
    const snapshot = getProjectSnapshot();
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "project.sfdev.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function uploadProject() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result as string);
          const result = SkillForgeFileSchema.safeParse(parsed);
          if (result.success) {
            loadEntities(result.data.entities as Entity[], result.data.skillTrees as SkillTree[] | undefined);
          } else {
            alert("Invalid project file");
          }
        } catch {
          alert("Failed to parse file");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  function resetProject() {
    localStorage.removeItem(STORAGE_KEY);
    loadEntities([]);
    addEntity("skill", "o_skill_whirlwind");
    addEntity("birth", "o_whirlwind_birth");
    addEntity("aoe", "o_whirlwind_aoe");
    addEntity("buff", "o_b_whirlwind");
    addEntity("passive", "o_pass_skill_sharpened_edge");
  }

  async function loadSeedProject() {
    const resp = await fetch("/data/seed-project.json");
    const data = await resp.json();
    const result = SkillForgeFileSchema.safeParse(data);
    if (result.success) {
      loadEntities(result.data.entities as Entity[], result.data.skillTrees as SkillTree[] | undefined);
    } else {
      alert("Seed project validation failed");
    }
  }
</script>

<div class="editor-page">
  <!-- Header -->
  <header class="editor-header">
    <span class="app-name">SkillForge</span>
    <div class="header-sep"></div>
    <span class="page-title">Editor</span>
    <div class="header-actions">
      <button
        class="header-btn"
        class:header-btn-active={csxMode}
        onclick={() => { csxMode = !csxMode; }}
      >📜 CSX</button>
      <div class="header-sep"></div>
      <button class="header-btn header-btn-accent" onclick={loadSeedProject}>🌱 Seed</button>
      <button class="header-btn" onclick={uploadProject}>📂 Load</button>
      <button class="header-btn" onclick={downloadProject}>💾 Save</button>
      <button class="header-btn header-btn-danger" onclick={resetProject}>🗑 Reset</button>
    </div>
  </header>

  <!-- Main area -->
  <div class="editor-main">
    <!-- Left: Object Browser -->
    <div class="panel panel-left">
      <ObjectBrowser />
    </div>

    <!-- Right: Context-sensitive content -->
    {#if csxMode}
      <!-- CSX Preview (project-level) -->
      <div class="panel panel-right">
        <div class="content-header">
          <span class="content-title">📜 CSX Injection Script</span>
          <span class="content-tag">{csxScript.split("\n").length} lines</span>
        </div>
        <div class="code-scroll">
          <pre class="code-block">{csxScript}</pre>
        </div>
      </div>

    {:else if tree}
      <!-- Tree selected → canvas -->
      <div class="panel panel-right">
        <TreeCanvas {tree} />
      </div>

    {:else if entity && selection?.type === "handler" && selectedHookName}
      <!-- Handler selected → Block Editor with breadcrumb -->
      <div class="panel panel-right">
        <div class="entity-layout">
          <div class="entity-form-col">
            <EntityEditor />
          </div>
          <div class="entity-editor-col">
            <!-- Breadcrumb -->
            <div class="breadcrumb">
              <button class="breadcrumb-link" onclick={handleBackToEntity}>
                {entity.objectName}
              </button>
              <span class="breadcrumb-sep">›</span>
              <span class="breadcrumb-current">{selectedHookName}</span>
              <span class="content-tag">{handlerBody?.length ?? 0} stmt</span>
            </div>
            <div class="content-scroll">
              <BlockView
                stmts={handlerBody ?? []}
                kind={entity.kind}
                hook={selectedHookName}
                onUpdate={handleBodyUpdate}
              />
            </div>
          </div>
        </div>
      </div>

    {:else if entity}
      <!-- Entity selected (no hook) → GML Overview -->
      <div class="panel panel-right">
        <div class="entity-layout">
          <div class="entity-form-col">
            <EntityEditor />
          </div>
          <div class="entity-editor-col">
            <GmlOverview {entity} {entityIdx} />
          </div>
        </div>
      </div>

    {:else}
      <!-- Nothing selected -->
      <div class="panel panel-right">
        <div class="empty-state">
          <div class="empty-icon">📋</div>
          <div class="empty-text">选择一个对象开始编辑</div>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .editor-page {
    display: flex;
    flex-direction: column;
    height: 100vh;
    background: var(--color-bg-app);
    color: var(--color-text-default);
  }

  /* ── Header ── */

  .editor-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 16px;
    background: var(--color-bg-surface);
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .app-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-bright);
    letter-spacing: -0.01em;
  }

  .header-sep {
    width: 1px;
    height: 14px;
    background: var(--color-border-subtle);
  }

  .page-title {
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .header-actions {
    margin-left: auto;
    display: flex;
    gap: 4px;
  }

  .header-btn {
    background: none;
    border: 1px solid var(--color-border-subtle);
    color: var(--color-text-muted);
    font-size: 11px;
    padding: 3px 10px;
    border-radius: 4px;
    cursor: pointer;
    transition: all 0.1s;
  }
  .header-btn:hover {
    color: var(--color-text-default);
    background: var(--color-bg-elevated);
    border-color: var(--color-border-default);
  }
  .header-btn-danger:hover {
    color: var(--color-danger);
    border-color: var(--color-danger);
  }
  .header-btn-accent {
    color: var(--color-accent);
    border-color: var(--color-accent);
  }
  .header-btn-accent:hover {
    background: color-mix(in srgb, var(--color-accent) 15%, transparent);
  }
  .header-btn-active {
    color: var(--color-text-bright);
    background: var(--color-bg-elevated);
    border-color: var(--color-accent);
  }

  /* ── Main layout ── */

  .editor-main {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  .panel {
    overflow: hidden;
  }

  .panel-left {
    width: 240px;
    flex-shrink: 0;
    background: var(--color-bg-surface);
    border-right: 1px solid var(--color-border-subtle);
  }

  .panel-right {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--color-bg-app);
  }

  /* ── Entity editor 2-column layout ── */

  .entity-layout {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .entity-form-col {
    width: 320px;
    flex-shrink: 0;
    overflow-y: auto;
    border-right: 1px solid var(--color-border-subtle);
  }

  .entity-editor-col {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  /* ── Content area ── */

  .content-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .content-title {
    font-size: 12px;
    font-weight: 500;
    color: var(--color-text-muted);
    font-family: var(--font-mono);
  }

  .content-tag {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    padding: 1px 5px;
    border-radius: 3px;
    background: var(--color-bg-elevated);
    color: var(--color-text-faint);
  }

  .content-scroll {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
  }

  /* ── Breadcrumb ── */

  .breadcrumb {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .breadcrumb-link {
    background: none;
    border: none;
    color: var(--color-accent);
    font-size: 12px;
    font-family: var(--font-mono);
    cursor: pointer;
    padding: 0;
    text-decoration: none;
  }
  .breadcrumb-link:hover {
    text-decoration: underline;
  }

  .breadcrumb-sep {
    color: var(--color-text-faint);
    font-size: 12px;
  }

  .breadcrumb-current {
    font-size: 12px;
    font-weight: 500;
    color: var(--color-text-muted);
    font-family: var(--font-mono);
  }

  /* ── Code preview ── */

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

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    gap: 8px;
    color: var(--color-text-faint);
  }
  .empty-icon {
    font-size: 32px;
    opacity: 0.5;
  }
  .empty-text {
    font-size: 12px;
  }
</style>
