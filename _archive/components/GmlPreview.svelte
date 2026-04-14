<script lang="ts">
  import type { GeneratedEvent } from "$lib/codegen";
  import { codeToHtml } from "shiki";

  let { events }: { events: GeneratedEvent[] } = $props();
  let activeFile = $state(0);

  // Reset tab when events change and current tab would be out of bounds
  $effect(() => {
    if (activeFile >= events.length) activeFile = 0;
  });

  let highlightedHtml = $state("");

  // Highlight active file with Shiki
  $effect(() => {
    const code = events[activeFile]?.code ?? "";
    const filename = events[activeFile]?.filename ?? "";
    const lang = filename.endsWith(".json") ? "json" : "c";
    codeToHtml(code, { lang, theme: "tokyo-night" }).then((html) => {
      highlightedHtml = html;
    });
  });
</script>

<div class="flex flex-col h-full min-h-0">
  <!-- File tabs -->
  <div class="flex flex-wrap gap-0.5 px-2 py-1 bg-bg-surface border-b border-border-subtle shrink-0">
    {#each events as event, i}
      <button
        class="px-1.5 py-0.5 text-[11px] rounded-sm transition-colors {activeFile === i
          ? 'bg-bg-elevated text-text-bright'
          : 'text-text-muted hover:text-text-default hover:bg-bg-elevated'}"
        onclick={() => (activeFile = i)}
      >
        {event.filename.replace("gml_Object_", "").replace(".gml", "")}
      </button>
    {/each}
  </div>

  <!-- Code -->
  <div class="flex-1 overflow-auto p-3 bg-bg-app touch-scroll min-h-0">
    {#if highlightedHtml}
      {@html highlightedHtml}
    {:else if events[activeFile]}
      <pre class="text-xs font-mono text-text-bright leading-relaxed whitespace-pre">{events[activeFile].code}</pre>
    {/if}
  </div>
</div>
