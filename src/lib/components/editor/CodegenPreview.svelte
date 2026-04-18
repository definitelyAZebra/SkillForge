<script lang="ts">
  import type { Entity, EntityKindValue, EntityMeta } from "$lib/schema/entity";
  import type { GmlStmt } from "$lib/codegen/gml-ast";
  import { generateHookBoilerplate } from "$lib/codegen/hook-boilerplate";
  import { assembleEvent } from "$lib/codegen/assemble-event";
  import { printStmtStr } from "$lib/codegen/gml-ast-printer";
  import { resolveGmlEvent } from "$lib/schema/hooks";

  interface Props {
    entity: Entity;
    selectedHook: string | null;
  }
  let { entity, selectedHook }: Props = $props();

  /** Structured codegen result: separate boilerplate vs body lines. */
  interface CodeSection {
    lines: string;
    kind: "boilerplate" | "body" | "comment";
  }

  const sections = $derived.by((): CodeSection[] => {
    if (!selectedHook) return [];

    const handler = entity.handlers.find((h) => h.hook === selectedHook);
    const canvasBody: readonly GmlStmt[] = handler?.body ?? [];
    const gmlEvent = resolveGmlEvent(selectedHook, entity.kind as EntityKindValue);

    // Get boilerplate parts
    const bp = generateHookBoilerplate({
      kind: entity.kind as EntityKindValue,
      hook: selectedHook,
      meta: entity.meta,
    });

    const result: CodeSection[] = [];

    // Event header comment
    const eventLabel = gmlEvent ?? selectedHook;
    result.push({ lines: `/// ${entity.objectName} — ${eventLabel}`, kind: "comment" });

    // Prefix (boilerplate)
    if (bp.prefix.length > 0) {
      result.push({ lines: "// ── auto: guard / setup ──", kind: "comment" });
      const prefixCode = bp.prefix.map((s) => printStmtStr(s)).join("\n");
      result.push({ lines: prefixCode, kind: "boilerplate" });
    }

    // Body — run through assembleEvent to get macro expansion + wrapping
    if (canvasBody.length > 0 || bp.wrapBody) {
      if (bp.prefix.length > 0 || bp.suffix.length > 0) {
        result.push({ lines: "// ── your code ──", kind: "comment" });
      }
      // Expand macros in body
      const assembled = assembleEvent(
        { kind: entity.kind as EntityKindValue, hook: selectedHook, meta: entity.meta },
        canvasBody,
      );
      // Extract just the body portion: assembled = prefix + wrappedBody + suffix
      // We need to isolate the middle part
      const prefixLen = bp.prefix.length;
      const suffixLen = bp.suffix.length;
      const bodyStmts = assembled.slice(prefixLen, assembled.length - suffixLen);

      if (bodyStmts.length > 0) {
        const bodyCode = bodyStmts.map((s) => printStmtStr(s)).join("\n");
        result.push({ lines: bodyCode, kind: "body" });
      } else {
        result.push({ lines: "// (empty — add blocks in the editor)", kind: "comment" });
      }
    } else {
      result.push({ lines: "// (empty — add blocks in the editor)", kind: "comment" });
    }

    // Suffix (boilerplate)
    if (bp.suffix.length > 0) {
      result.push({ lines: "// ── auto: post-processing ──", kind: "comment" });
      const suffixCode = bp.suffix.map((s) => printStmtStr(s)).join("\n");
      result.push({ lines: suffixCode, kind: "boilerplate" });
    }

    return result;
  });

  const hasBoilerplate = $derived(
    sections.some((s) => s.kind === "boilerplate")
  );
</script>

<div class="codegen-preview">
  {#if !selectedHook}
    <div class="hint">
      <div class="hint-icon">👆</div>
      <div class="hint-text">选择一个 Hook 查看生成代码</div>
    </div>
  {:else}
    {#if hasBoilerplate}
      <div class="legend">
        <span class="legend-item"><span class="dot dot-auto"></span> auto-generated</span>
        <span class="legend-item"><span class="dot dot-body"></span> your code</span>
      </div>
    {/if}
    <pre class="code-block">{#each sections as section}{#if section.kind === "comment"}<span class="line-comment">{section.lines}</span>{:else if section.kind === "boilerplate"}<span class="line-boilerplate">{section.lines}</span>{:else}<span class="line-body">{section.lines}</span>{/if}
{/each}</pre>
  {/if}
</div>

<style>
  .codegen-preview {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .hint {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    gap: 8px;
    color: var(--color-text-faint);
  }
  .hint-icon {
    font-size: 32px;
    opacity: 0.5;
  }
  .hint-text {
    font-size: 12px;
  }

  .legend {
    display: flex;
    gap: 16px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--color-border-subtle);
    font-size: 10px;
    color: var(--color-text-faint);
    flex-shrink: 0;
  }
  .legend-item {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .dot-auto {
    background: var(--color-text-faint);
    opacity: 0.5;
  }
  .dot-body {
    background: var(--color-accent);
  }

  .code-block {
    flex: 1;
    overflow: auto;
    margin: 0;
    padding: 12px 16px;
    font-family: var(--font-mono);
    font-size: 11px;
    line-height: 1.6;
    white-space: pre;
    tab-size: 4;
  }

  .line-comment {
    color: var(--color-text-faint);
    opacity: 0.6;
  }
  .line-boilerplate {
    color: var(--color-text-faint);
    opacity: 0.45;
  }
  .line-body {
    color: var(--color-text-default);
  }
</style>
