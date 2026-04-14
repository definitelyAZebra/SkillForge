<script lang="ts">
  import type { StatFormula, Expr } from "$lib/schema";
  import { lit, ref, binop } from "$lib/schema";
  import { exprToGml } from "$lib/codegen";
  import { BUFF_STAT_KEYS } from "$lib/data/buff-stat-keys";

  let { formulas = $bindable() }: { formulas: StatFormula[] } = $props();

  const COMMON_STATS = [
    "Weapon_Damage", "Bodypart_Damage", "Armor_Damage",
    "Bleeding_Chance", "Stagger_Chance", "Knockback_Chance",
    "CTA", "Fumble", "Hit_Chance", "CRT",
    "Slashing_Damage", "Piercing_Damage", "Blunt_Damage",
    "Fire_Damage", "Shock_Damage", "Frost_Damage",
    "Poison_Damage", "Caustic_Damage", "Arcane_Damage",
  ];

  /** All valid buff-channel stat keys as a set for O(1) lookup */
  const validStatKeys = new Set<string>(BUFF_STAT_KEYS);

  function isValidStat(stat: string): boolean {
    return validStatKeys.has(stat);
  }

  const ATTRIBUTES = [
    "STR", "AGL", "PRC", "VIT", "WIL",
    "Pyromantic_Power", "Geomantic_Power", "Electromantic_Power",
    "Cryomantic_Power", "Magic_Power",
  ];

  // Decompose "base + coeff * owner.ATTR" pattern
  function decomposeLinear(expr: Expr): { base: number; coeff: number; attr: string } | null {
    // base + coeff * owner.ATTR
    if (expr.t === "binop" && expr.op === "+") {
      if (expr.l.t === "lit" && typeof expr.l.v === "number") {
        const right = expr.r;
        if (right.t === "binop" && right.op === "*") {
          if (right.l.t === "lit" && typeof right.l.v === "number" && right.r.t === "ref") {
            return { base: expr.l.v, coeff: right.l.v, attr: right.r.path };
          }
        }
      }
    }
    // coeff * owner.ATTR (no base)
    if (expr.t === "binop" && expr.op === "*") {
      if (expr.l.t === "lit" && typeof expr.l.v === "number" && expr.r.t === "ref") {
        return { base: 0, coeff: expr.l.v, attr: expr.r.path };
      }
    }
    // Just a literal
    if (expr.t === "lit" && typeof expr.v === "number") {
      return { base: expr.v, coeff: 0, attr: "owner.STR" };
    }
    return null;
  }

  function buildLinearExpr(base: number, coeff: number, attr: string): Expr {
    const scaling = binop("*", lit(coeff), ref(attr));
    if (base === 0) return scaling;
    return binop("+", lit(base), scaling);
  }

  function addFormula() {
    formulas = [...formulas, {
      stat: "Weapon_Damage",
      expr: binop("+", lit(10), binop("*", lit(2), ref("owner.STR"))),
    }];
  }

  function removeFormula(index: number) {
    formulas = formulas.filter((_, i) => i !== index);
  }

  function updateExpr(index: number, base: number, coeff: number, attr: string) {
    formulas = formulas.map((f, i) =>
      i === index ? { ...f, expr: buildLinearExpr(base, coeff, attr) } : f
    );
  }

  function formatExpr(expr: Expr): string {
    return exprToGml(expr);
  }
</script>

<div class="space-y-2">
  <div class="flex items-center justify-between">
    <span class="text-[11px] font-medium text-text-faint uppercase tracking-wider">Stat Formulas (Other_17)</span>
    <button
      onclick={addFormula}
      class="px-2 py-0.5 text-xs text-accent hover:bg-accent/10 rounded-sm transition-colors"
    >
      + Add
    </button>
  </div>

  {#if formulas.length === 0}
    <p class="text-text-faint text-xs italic">No formulas. Skill will use event_inherited() only.</p>
  {/if}

  {#each formulas as formula, i}
    {@const linear = decomposeLinear(formula.expr)}
    <div class="flex items-start gap-2 p-2 bg-bg-elevated rounded-sm border border-border-subtle">
      <div class="flex-1 space-y-1.5">
        <!-- Stat name -->
        <div class="flex items-center gap-1.5">
          <select
            value={formula.stat}
            onchange={(e) => {
              const target = e.target as HTMLSelectElement;
              formulas = formulas.map((f, j) => j === i ? { ...f, stat: target.value } : f);
            }}
            class="flex-1 bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright font-mono focus:border-accent focus:outline-none"
          >
            <optgroup label="Common">
              {#each COMMON_STATS as s}
                <option value={s}>{s}</option>
              {/each}
            </optgroup>
            <optgroup label="All ({BUFF_STAT_KEYS.length})">
              {#each BUFF_STAT_KEYS.filter(k => !COMMON_STATS.includes(k)) as s}
                <option value={s}>{s}</option>
              {/each}
            </optgroup>
            {#if !isValidStat(formula.stat)}
              <option value={formula.stat}>{formula.stat} (unknown)</option>
            {/if}
          </select>
          <input
            type="text"
            value={formula.stat}
            list="buff-stat-keys"
            oninput={(e) => {
              const target = e.target as HTMLInputElement;
              formulas = formulas.map((f, j) => j === i ? { ...f, stat: target.value } : f);
            }}
            class="w-32 bg-bg-inset border rounded-sm px-1.5 py-0.5 text-[11px] font-mono focus:border-accent focus:outline-none {isValidStat(formula.stat) ? 'border-border-subtle text-text-muted' : 'border-danger/50 text-danger'}"
            placeholder="or type custom"
          />
          {#if !isValidStat(formula.stat) && formula.stat.length > 0}
            <span class="text-danger text-[10px] whitespace-nowrap" title="Not a known buff-channel stat key">⚠</span>
          {/if}
        </div>

        <!-- Linear formula editor -->
        {#if linear}
          <div class="flex items-center gap-1 text-xs">
            <input
              type="number"
              value={linear.base}
              step="any"
              onchange={(e) => updateExpr(i, Number((e.target as HTMLInputElement).value), linear.coeff, linear.attr)}
              class="w-14 bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-text-bright text-center font-mono focus:border-accent focus:outline-none"
            />
            <span class="text-text-faint">+</span>
            <input
              type="number"
              value={linear.coeff}
              step="any"
              onchange={(e) => updateExpr(i, linear.base, Number((e.target as HTMLInputElement).value), linear.attr)}
              class="w-14 bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-text-bright text-center font-mono focus:border-accent focus:outline-none"
            />
            <span class="text-text-faint">×</span>
            <select
              value={linear.attr}
              onchange={(e) => updateExpr(i, linear.base, linear.coeff, (e.target as HTMLSelectElement).value)}
              class="flex-1 bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-text-bright font-mono focus:border-accent focus:outline-none"
            >
              {#each ATTRIBUTES as a}
                <option value="owner.{a}">{a}</option>
              {/each}
              {#if !ATTRIBUTES.some(a => linear.attr === `owner.${a}`)}
                <option value={linear.attr}>{linear.attr} (custom)</option>
              {/if}
            </select>
          </div>
        {/if}

        <!-- GML preview -->
        <div class="text-[11px] font-mono px-1.5 py-1 bg-bg-app rounded-sm text-accent/80">
          ds_map_replace(data, "{formula.stat}", {formatExpr(formula.expr)});
        </div>
      </div>
      <button
        onclick={() => removeFormula(i)}
        class="text-text-faint hover:text-danger text-xs px-0.5 transition-colors"
      >✕</button>
    </div>
  {/each}
</div>

<datalist id="buff-stat-keys">
  {#each BUFF_STAT_KEYS as k}
    <option value={k}></option>
  {/each}
</datalist>
