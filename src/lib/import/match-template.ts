/**
 * match-template.ts — Recursive AST template matching engine.
 *
 * Given a "template AST" (produced by MacroDef.expand() with HOLE sentinels),
 * match it against an input AST and extract bindings for each HOLE.
 *
 * This is the reverse of expand(): from expanded GML AST back to macro_call.
 *
 * ## Algorithm
 *
 * Recursive structural comparison:
 *   - Primitive values (string, number, boolean): exact equality
 *   - HOLE nodes: match any subtree, capture into bindings
 *   - HOLE_SEQ nodes: match a consecutive run of N items in an array (greedy)
 *   - Arrays: element-wise match (with HOLE_SEQ support for variable-length segments)
 *   - Objects: key-by-key recursive match (template keys must be subset of input keys)
 *
 * ## Soundness
 *
 * This is sound because we compare structurally at every level — no flattening
 * or serialization that could lose tree structure information.
 */

// ═══════════════════════════════════════════════════════════════
// HOLE sentinel types
// ═══════════════════════════════════════════════════════════════

/** Matches any single AST node (expr or stmt). */
export interface HoleExpr {
  readonly t: "@@hole";
  readonly name: string;
}

/**
 * Matches a consecutive run of 0..N elements in an array.
 * Used for variable-length macro params (e.g. onHitEffects in meleeStrike).
 *
 * Each matched element is independently matched against `elementTemplate`
 * (if provided), extracting per-element bindings.
 */
export interface HoleSeq {
  readonly t: "@@hole_seq";
  readonly name: string;
  /** If set, each captured element must match this sub-template. */
  readonly elementTemplate?: unknown;
}

/** Matches a consecutive run of 0..N statements — the "children" slot of container macros. */
export interface HoleChildren {
  readonly t: "@@hole_children";
  readonly name: string;
}

export type Hole = HoleExpr | HoleSeq | HoleChildren;

// Constructors
export function HOLE(name: string): HoleExpr {
  return { t: "@@hole", name };
}

export function HOLE_SEQ(name: string, elementTemplate?: unknown): HoleSeq {
  return { t: "@@hole_seq", name, ...(elementTemplate ? { elementTemplate } : {}) };
}

export function HOLE_CHILDREN(name: string): HoleChildren {
  return { t: "@@hole_children", name };
}

function isHole(x: unknown): x is Hole {
  if (x === null || x === undefined || typeof x !== "object") return false;
  const t = (x as any).t;
  return t === "@@hole" || t === "@@hole_seq" || t === "@@hole_children";
}

function isHoleExpr(x: unknown): x is HoleExpr {
  return x !== null && typeof x === "object" && (x as any).t === "@@hole";
}

function isHoleSeq(x: unknown): x is HoleSeq {
  return x !== null && typeof x === "object" && (x as any).t === "@@hole_seq";
}

function isHoleChildren(x: unknown): x is HoleChildren {
  return x !== null && typeof x === "object" && (x as any).t === "@@hole_children";
}

// ═══════════════════════════════════════════════════════════════
// Bindings
// ═══════════════════════════════════════════════════════════════

export type Bindings = Map<string, unknown>;

// ═══════════════════════════════════════════════════════════════
// Core matching
// ═══════════════════════════════════════════════════════════════

/**
 * Match `template` against `input`, populating `bindings` with captured HOLEs.
 * Returns true if match succeeds.
 *
 * The bindings map is mutated on success. On failure, it may contain partial
 * bindings — callers should clone before calling if rollback is needed.
 */
export function matchNode(template: unknown, input: unknown, bindings: Bindings): boolean {
  // HOLE — capture any subtree
  if (isHoleExpr(template)) {
    bindings.set(template.name, input);
    return true;
  }

  // Primitive equality
  if (template === input) return true;
  if (template === null || input === null) return false;
  if (template === undefined || input === undefined) return false;

  const tType = typeof template;
  const iType = typeof input;
  if (tType !== iType) return false;
  if (tType !== "object") return false; // primitives already checked

  // Array matching (with HOLE_SEQ / HOLE_CHILDREN support)
  if (Array.isArray(template)) {
    if (!Array.isArray(input)) return false;
    return matchArray(template, input, bindings);
  }

  // Object matching — key-by-key recursive
  const tObj = template as Record<string, unknown>;
  const iObj = input as Record<string, unknown>;

  // All template keys must exist and match in input
  for (const key of Object.keys(tObj)) {
    if (!(key in iObj)) {
      // Template has a key that input doesn't — mismatch
      // Exception: optional keys with undefined value in template
      if (tObj[key] === undefined) continue;
      return false;
    }
    if (!matchNode(tObj[key], iObj[key], bindings)) return false;
  }

  return true;
}

/**
 * Match template array against input array.
 * Handles HOLE_SEQ and HOLE_CHILDREN which consume variable-length segments.
 */
function matchArray(template: unknown[], input: unknown[], bindings: Bindings): boolean {
  // Fast path: no holes in template — must be same length, element-wise match
  const hasVarHole = template.some((el) => isHoleSeq(el) || isHoleChildren(el));
  if (!hasVarHole) {
    if (template.length !== input.length) return false;
    for (let i = 0; i < template.length; i++) {
      if (!matchNode(template[i], input[i], bindings)) return false;
    }
    return true;
  }

  // Slow path: backtracking match with variable-length holes
  return matchArrayBacktrack(template, 0, input, 0, bindings);
}

/**
 * Backtracking array match — supports HOLE_SEQ and HOLE_CHILDREN consuming 0..N elements.
 */
function matchArrayBacktrack(
  template: unknown[],
  ti: number,
  input: unknown[],
  ii: number,
  bindings: Bindings,
): boolean {
  // Both exhausted → success
  if (ti === template.length && ii === input.length) return true;
  // Template exhausted but input remains → fail (unless template ended)
  if (ti === template.length) return false;

  const tElem = template[ti];

  if (isHoleSeq(tElem)) {
    // Try consuming 0..N elements from input (greedy: try longest first)
    for (let len = input.length - ii; len >= 0; len--) {
      const captured = input.slice(ii, ii + len);

      // If elementTemplate is set, validate each captured element
      if (tElem.elementTemplate) {
        const allMatch = captured.every((el) => {
          const subBindings: Bindings = new Map();
          return matchNode(tElem.elementTemplate, el, subBindings);
        });
        if (!allMatch) continue;
      }

      const savedBindings = new Map(bindings);
      bindings.set(tElem.name, captured);
      if (matchArrayBacktrack(template, ti + 1, input, ii + len, bindings)) {
        return true;
      }
      // Restore bindings on backtrack
      restoreBindings(bindings, savedBindings);
    }
    return false;
  }

  if (isHoleChildren(tElem)) {
    // Same as HOLE_SEQ but captures as "children" (stmt array)
    for (let len = input.length - ii; len >= 0; len--) {
      const captured = input.slice(ii, ii + len);
      const savedBindings = new Map(bindings);
      bindings.set(tElem.name, captured);
      if (matchArrayBacktrack(template, ti + 1, input, ii + len, bindings)) {
        return true;
      }
      restoreBindings(bindings, savedBindings);
    }
    return false;
  }

  // Regular element — must match one input element
  if (ii >= input.length) return false;
  const savedBindings = new Map(bindings);
  if (matchNode(tElem, input[ii], bindings)) {
    if (matchArrayBacktrack(template, ti + 1, input, ii + 1, bindings)) {
      return true;
    }
  }
  restoreBindings(bindings, savedBindings);
  return false;
}

function restoreBindings(bindings: Bindings, saved: Bindings): void {
  bindings.clear();
  for (const [k, v] of saved) bindings.set(k, v);
}

// ═══════════════════════════════════════════════════════════════
// Subsequence search — find a macro's stmts within a block's children
// ═══════════════════════════════════════════════════════════════

export interface SubseqMatch {
  start: number;
  length: number;
  bindings: Bindings;
}

/**
 * Find the first consecutive subsequence in `children` that matches `templateStmts`.
 * Returns match position + bindings, or null.
 *
 * templateStmts may contain HOLE_SEQ elements which match variable-length runs.
 */
export function findSubsequence(
  templateStmts: unknown[],
  children: unknown[],
): SubseqMatch | null {
  // The template array itself may have HOLE_SEQ — needs backtracking
  const hasVarHole = templateStmts.some((el) => isHoleSeq(el) || isHoleChildren(el));

  if (!hasVarHole) {
    // Fixed-length template: slide window
    const tLen = templateStmts.length;
    for (let start = 0; start <= children.length - tLen; start++) {
      const bindings: Bindings = new Map();
      let ok = true;
      for (let j = 0; j < tLen; j++) {
        if (!matchNode(templateStmts[j], children[start + j], bindings)) {
          ok = false;
          break;
        }
      }
      if (ok) return { start, length: tLen, bindings };
    }
    return null;
  }

  // Variable-length template: try each start position
  for (let start = 0; start <= children.length; start++) {
    const bindings: Bindings = new Map();
    // Try to match template against children[start..]
    if (matchArrayBacktrack(templateStmts, 0, children, start, bindings)) {
      // Determine consumed length
      const consumed = computeConsumed(templateStmts, bindings, children.length - start);
      return { start, length: consumed, bindings };
    }
  }
  return null;
}

/** Compute how many input elements were consumed by a successful match. */
function computeConsumed(
  template: unknown[],
  bindings: Bindings,
  maxLen: number,
): number {
  let total = 0;
  for (const tElem of template) {
    if (isHoleSeq(tElem) || isHoleChildren(tElem)) {
      const captured = bindings.get(tElem.name);
      total += Array.isArray(captured) ? captured.length : 0;
    } else {
      total += 1;
    }
  }
  return total;
}
