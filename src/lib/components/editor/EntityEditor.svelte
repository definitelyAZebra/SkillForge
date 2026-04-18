<script lang="ts">
  import {
    getSelection,
    getSelectedEntity,
    getEntities,
    getSkillTrees,
    updateEntityMeta,
    updateEntityObjectName,
    KIND_LABELS,
    KIND_PREFIX,
  } from "$lib/stores/project.svelte";
  import type { EntityKindValue, EntityMeta } from "$lib/schema/entity";
  import { getTraitFieldsForKind, getTraitGroupsForKind, type TraitFieldDef, type SelectOption } from "$lib/schema/traits";
  import HookList from "./HookList.svelte";

  const selection = $derived(getSelection());
  const entity = $derived(getSelectedEntity());
  const entities = $derived(getEntities());

  // ── Object name prefix/suffix ──

  const prefix = $derived(entity ? KIND_PREFIX[entity.kind] : "");
  const suffix = $derived(
    entity
      ? entity.objectName.startsWith(prefix) ? entity.objectName.slice(prefix.length) : entity.objectName
      : ""
  );

  function handleSuffixChange(e: Event) {
    if (!selection || !entity) return;
    const newSuffix = (e.target as HTMLInputElement).value;
    updateEntityObjectName(selection.entityIdx, prefix + newSuffix);
  }

  // ── Trait updates ──

  function setTrait(key: string, value: unknown) {
    if (!selection || !entity) return;
    const current = entity.meta ?? {};
    updateEntityMeta(selection.entityIdx, { ...current, [key]: value });
  }

  function handleBooleanToggle(key: string) {
    if (!entity) return;
    const current = (entity.meta as Record<string, unknown>)?.[key] ?? false;
    setTrait(key, !current);
  }

  function handleStringChange(key: string, e: Event) {
    const val = (e.target as HTMLInputElement).value;
    setTrait(key, val || undefined);
  }

  function handleNumberChange(key: string, e: Event) {
    const raw = (e.target as HTMLInputElement).value;
    setTrait(key, raw ? Number(raw) : undefined);
  }

  function handleStringArrayChange(key: string, e: Event) {
    const raw = (e.target as HTMLInputElement).value;
    const arr = raw.split(",").map((s) => s.trim()).filter(Boolean);
    setTrait(key, arr.length > 0 ? arr : undefined);
  }

  function handleEntityRefChange(key: string, e: Event) {
    const val = (e.target as HTMLSelectElement).value;
    setTrait(key, val || undefined);
  }

  function handleSelectChange(key: string, e: Event) {
    const val = (e.target as HTMLSelectElement).value;
    setTrait(key, val || undefined);
  }

  function handleMultiSelectToggle(key: string, optionValue: string) {
    if (!entity) return;
    const current = ((entity.meta as Record<string, unknown>)?.[key] as string[] ?? []);
    const next = current.includes(optionValue)
      ? current.filter((v) => v !== optionValue)
      : [...current, optionValue];
    setTrait(key, next.length > 0 ? next : undefined);
  }

  // ── Derived trait rendering data ──

  const traitGroups = $derived(entity ? getTraitGroupsForKind(entity.kind) : []);
  const traitFields = $derived(entity ? getTraitFieldsForKind(entity.kind) : []);

  function fieldsForGroup(groupKey: string): readonly TraitFieldDef[] {
    return traitFields.filter((f) => f.group === groupKey);
  }

  function getTraitValue(key: string): unknown {
    return (entity?.meta as Record<string, unknown>)?.[key];
  }

  /** Entity names for entityRef dropdowns, optionally filtered by kind. */
  function getEntityRefOptions(filterKinds?: readonly EntityKindValue[]): string[] {
    if (!filterKinds) return entities.map((e) => e.objectName);
    return entities.filter((e) => filterKinds.includes(e.kind)).map((e) => e.objectName);
  }

  /** Resolve field options — dynamic (from skillTrees) or static. */
  function getFieldOptions(field: TraitFieldDef): readonly SelectOption[] {
    if (field.optionsFrom === "branches") {
      const trees = getSkillTrees();
      const seen = new Set<string>();
      return trees
        .map((t) => t.displayText)
        .filter((v) => { if (seen.has(v)) return false; seen.add(v); return true; })
        .map((v) => ({ value: v, label: v }));
    }
    if (field.optionsFrom === "tiers") {
      const trees = getSkillTrees();
      return trees.flatMap((t) =>
        t.tiers.map((tier) => {
          const tierNum = tier.name.match(/_tier(\d+)$/)?.[1] ?? "?";
          return {
            value: `global.${tier.name}`,
            label: `${t.displayText} T${tierNum}`,
            desc: `global.${tier.name}`,
          };
        }),
      );
    }
    return field.options ?? [];
  }
</script>

<div class="entity-editor">
  {#if !entity}
    <div class="empty-state">
      <div class="empty-icon">📋</div>
      <div class="empty-text">选择一个实体开始编辑</div>
    </div>

  {:else}
    <!-- Entity editor panel -->
    <div class="section">
      <div class="section-header">实体</div>

      <div class="field-group">
        <span class="field-label">对象名</span>
        <div class="prefix-input">
          <span class="prefix-label">{prefix}</span>
          <input
            type="text"
            class="field-input mono suffix-input"
            value={suffix}
            oninput={handleSuffixChange}
          />
        </div>
      </div>

      <div class="field-group">
        <span class="field-label">类型</span>
        <span class="kind-badge">{KIND_LABELS[entity.kind]}</span>
      </div>

      <div class="field-group">
        <span class="field-label">父对象</span>
        <span class="field-value mono">{entity.parent}</span>
      </div>
    </div>

    <!-- Data-driven trait sections -->
    {#each traitGroups as group}
      <div class="section">
        <div class="section-header">{group.label}</div>

        {#each fieldsForGroup(group.key) as field}
          {#if field.type === "boolean"}
            <label class="checkbox-field">
              <input
                type="checkbox"
                checked={getTraitValue(field.key) === true}
                onchange={() => handleBooleanToggle(field.key)}
              />
              <span class="checkbox-label">{field.label}</span>
              {#if field.desc}
                <span class="checkbox-desc">{field.desc}</span>
              {/if}
            </label>

          {:else if field.type === "string"}
            <div class="field-group">
              <span class="field-label">{field.label}</span>
              {#if field.desc}<span class="field-desc">{field.desc}</span>{/if}
              <input
                type="text"
                class="field-input mono"
                value={getTraitValue(field.key) ?? ""}
                placeholder={field.placeholder ?? ""}
                oninput={(e) => handleStringChange(field.key, e)}
              />
            </div>

          {:else if field.type === "number"}
            <div class="field-group">
              <span class="field-label">{field.label}</span>
              {#if field.desc}<span class="field-desc">{field.desc}</span>{/if}
              <input
                type="number"
                class="field-input mono"
                value={getTraitValue(field.key) ?? ""}
                placeholder={field.placeholder ?? ""}
                oninput={(e) => handleNumberChange(field.key, e)}
              />
            </div>

          {:else if field.type === "string[]"}
            <div class="field-group">
              <span class="field-label">{field.label}</span>
              {#if field.desc}<span class="field-desc">{field.desc}</span>{/if}
              <input
                type="text"
                class="field-input mono"
                value={(getTraitValue(field.key) as string[] ?? []).join(", ")}
                placeholder={field.placeholder ?? ""}
                oninput={(e) => handleStringArrayChange(field.key, e)}
              />
            </div>

          {:else if field.type === "entityRef"}
            <div class="field-group">
              <span class="field-label">{field.label}</span>
              {#if field.desc}<span class="field-desc">{field.desc}</span>{/if}
              <select
                class="field-select mono"
                value={getTraitValue(field.key) ?? ""}
                onchange={(e) => handleEntityRefChange(field.key, e)}
              >
                <option value="">（未选择）</option>
                {#each getEntityRefOptions(field.filterKinds) as name}
                  <option value={name}>{name}</option>
                {/each}
              </select>
            </div>

          {:else if field.type === "select"}
            <div class="field-group">
              <span class="field-label">{field.label}</span>
              {#if field.desc}<span class="field-desc">{field.desc}</span>{/if}
              <select
                class="field-select"
                value={getTraitValue(field.key) ?? ""}
                onchange={(e) => handleSelectChange(field.key, e)}
              >
                <option value="">（未选择）</option>
                {#each getFieldOptions(field) as opt}
                  <option value={opt.value} title={opt.desc ?? ""}>{opt.label}</option>
                {/each}
              </select>
            </div>

          {:else if field.type === "multiSelect"}
            <div class="field-group">
              <span class="field-label">{field.label}</span>
              {#if field.desc}<span class="field-desc">{field.desc}</span>{/if}
              <div class="multi-select-group">
                {#each getFieldOptions(field) as opt}
                  <label class="multi-select-item">
                    <input
                      type="checkbox"
                      checked={(getTraitValue(field.key) as string[] ?? []).includes(opt.value)}
                      onchange={() => handleMultiSelectToggle(field.key, opt.value)}
                    />
                    <span class="multi-select-label">{opt.label}</span>
                  </label>
                {/each}
              </div>
            </div>
          {/if}
        {/each}
      </div>
    {/each}

    <!-- Hook list -->
    {#if selection}
      <HookList entityIdx={selection.entityIdx} />
    {/if}
  {/if}
</div>

<style>
  .entity-editor {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow-y: auto;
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

  .field-group { margin-bottom: 8px; }

  .field-label {
    display: block;
    font-size: 11px;
    color: var(--color-text-muted);
    margin-bottom: 3px;
  }

  .field-desc {
    display: block;
    font-size: 10px;
    color: var(--color-text-faint);
    margin-bottom: 3px;
  }

  .field-input {
    width: 100%;
    background: var(--color-bg-inset);
    border: 1px solid var(--color-border-subtle);
    border-radius: 4px;
    color: var(--color-text-bright);
    font-size: 12px;
    padding: 5px 8px;
    outline: none;
    transition: border-color 0.1s;
  }
  .field-input:focus { border-color: var(--color-accent); }
  .field-input.mono { font-family: var(--font-mono); font-size: 11px; }

  .field-select {
    width: 100%;
    background: var(--color-bg-inset);
    border: 1px solid var(--color-border-subtle);
    border-radius: 4px;
    color: var(--color-text-bright);
    font-size: 12px;
    padding: 5px 8px;
    outline: none;
  }

  .field-value { font-size: 12px; color: var(--color-text-default); }
  .field-value.mono { font-family: var(--font-mono); font-size: 11px; }

  .kind-badge {
    display: inline-block;
    font-size: 11px;
    padding: 3px 8px;
    border-radius: 4px;
    background: var(--color-bg-elevated);
    color: var(--color-text-muted);
  }

  .prefix-input {
    display: flex;
    align-items: center;
    background: var(--color-bg-inset);
    border: 1px solid var(--color-border-subtle);
    border-radius: 4px;
    overflow: hidden;
    transition: border-color 0.1s;
  }
  .prefix-input:focus-within { border-color: var(--color-accent); }

  .prefix-label {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--color-text-faint);
    padding: 5px 0 5px 8px;
    flex-shrink: 0;
    user-select: none;
  }

  .suffix-input {
    border: none !important;
    background: transparent !important;
    padding-left: 0 !important;
    outline: none;
  }

  .checkbox-field {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 0;
    cursor: pointer;
  }
  .checkbox-field input[type="checkbox"] { accent-color: var(--color-accent); }
  .checkbox-label { font-size: 12px; color: var(--color-text-default); min-width: 60px; }
  .checkbox-desc { font-size: 11px; color: var(--color-text-faint); }

  .multi-select-group {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  .multi-select-item {
    display: flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
  }
  .multi-select-item input[type="checkbox"] { accent-color: var(--color-accent); }
  .multi-select-label { font-size: 11px; color: var(--color-text-default); }
</style>
