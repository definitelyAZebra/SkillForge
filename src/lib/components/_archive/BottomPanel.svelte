<script lang="ts">
  import { getSelectedEntity, getEntities, getSelection } from "$lib/stores/project.svelte";
  import CodegenPreview from "./CodegenPreview.svelte";
  import FullOutput from "./FullOutput.svelte";
  import { generateCsx } from "$lib/codegen/generate-csx";

  const selection = $derived(getSelection());
  const entity = $derived(getSelectedEntity());
  const csxScript = $derived(generateCsx(getEntities()));

  const selectedHookName = $derived(
    selection?.type === "handler" ? selection.hook : null
  );

  let activeTab = $state<"gml" | "csx" | "full">("gml");
  let collapsed = $state(false);
</script>

<div class="bottom-panel" class:collapsed>
  <div class="panel-bar" role="button" tabindex="0" onclick={() => { collapsed = !collapsed; }} onkeydown={(e) => { if (e.key === "Enter") collapsed = !collapsed; }}>
    <span class="bar-toggle">{collapsed ? "▲" : "▼"}</span>
    <button
      class="bar-tab"
      class:active={activeTab === "gml"}
      onclick={(e) => { e.stopPropagation(); activeTab = "gml"; collapsed = false; }}
    >GML Preview</button>
    <button
      class="bar-tab"
      class:active={activeTab === "csx"}
      onclick={(e) => { e.stopPropagation(); activeTab = "csx"; collapsed = false; }}
    >CSX</button>
    <button
      class="bar-tab"
      class:active={activeTab === "full"}
      onclick={(e) => { e.stopPropagation(); activeTab = "full"; collapsed = false; }}
    >Full Output</button>
  </div>

  {#if !collapsed}
    <div class="panel-content">
      {#if activeTab === "gml"}
        {#if entity}
          <div class="preview-scroll">
            <CodegenPreview {entity} selectedHook={selectedHookName} />
          </div>
        {:else}
          <div class="preview-empty">选择一个实体查看 GML 预览</div>
        {/if}

      {:else if activeTab === "csx"}
        <div class="preview-scroll">
          <pre class="csx-output">{csxScript}</pre>
        </div>

      {:else if activeTab === "full"}
        <FullOutput />
      {/if}
    </div>
  {/if}
</div>

<style>
  .bottom-panel {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--color-border-subtle);
    background: var(--color-bg-surface);
    height: 200px;
    min-height: 32px;
    flex-shrink: 0;
    transition: height 0.15s ease;
  }
  .bottom-panel.collapsed {
    height: 32px;
  }

  .panel-bar {
    display: flex;
    align-items: center;
    gap: 0;
    height: 32px;
    padding: 0 8px;
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
    cursor: pointer;
    user-select: none;
  }

  .bar-toggle {
    font-size: 9px;
    color: var(--color-text-faint);
    padding: 0 6px;
    width: 24px;
    text-align: center;
  }

  .bar-tab {
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
    color: var(--color-text-muted);
    font-size: 11px;
    font-weight: 500;
    padding: 6px 12px;
    cursor: pointer;
    transition: all 0.1s;
    height: 100%;
  }
  .bar-tab:hover {
    color: var(--color-text-default);
  }
  .bar-tab.active {
    color: var(--color-text-bright);
    border-bottom-color: var(--color-accent);
  }

  .panel-content {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .preview-scroll {
    flex: 1;
    overflow: auto;
  }

  .preview-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    font-size: 12px;
    color: var(--color-text-faint);
  }

  .csx-output {
    margin: 0;
    padding: 12px;
    font-size: 11px;
    line-height: 1.5;
    white-space: pre;
    font-family: var(--font-mono, monospace);
    color: var(--color-text-default);
  }
</style>
