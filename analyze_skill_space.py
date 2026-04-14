# -*- coding: utf-8 -*-
"""
Batch analysis of Stoneshard skill GML objects.

Scans all skill Create_0, Other_17, Other_13 files from datamine
to extract the "skill space" — what fields vary, what patterns exist.

Output: SkillForge/analysis/skill_space.json
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

DATAMINE = Path(__file__).resolve().parent.parent / "stoneshard_datamine" / "output" / "CodeEntries"
OUT_DIR = Path(__file__).resolve().parent / "analysis"

# ── Patterns ───────────────────────────────────────────────────────

# Variable assignment: field = value;  or  field = expr;
ASSIGN_RE = re.compile(r'^(\w+)\s*=\s*(.+?)\s*;?\s*$')
# ds_map_replace(data, "key", expr)
MAP_REPLACE_RE = re.compile(r'ds_map_replace\(\s*data\s*,\s*"([^"]+)"\s*,\s*(.+?)\s*\)\s*;')
# ds_list_add(attribute, ...)
ATTR_RE = re.compile(r'ds_list_add\(\s*attribute\s*,\s*(.+?)\s*\)\s*;')
# scr_skill_atr(...)
SKILL_ATR_RE = re.compile(r'scr_skill_atr\(\s*(.+?)\s*\)')
# Function calls (top-level)
FUNC_CALL_RE = re.compile(r'\b(scr_\w+|instance_create_\w+|effect_create_\w+)\s*\(')
# event_inherited()
EVENT_INHERITED_RE = re.compile(r'event_inherited\(\)')


def parse_create(text: str) -> dict:
    """Extract field overrides from a Create_0 file."""
    result = {
        "has_event_inherited": bool(EVENT_INHERITED_RE.search(text)),
        "fields": {},
        "attributes": [],
        "skill_atr_key": None,
        "raw_lines": 0,
    }

    # Count non-empty, non-comment lines after event_inherited
    lines = text.strip().split('\n')
    result["raw_lines"] = len([l for l in lines if l.strip() and not l.strip().startswith('//')])

    # Skip everything before event_inherited
    after_inherited = False
    for line in lines:
        stripped = line.strip()
        if EVENT_INHERITED_RE.search(stripped):
            after_inherited = True
            continue
        if not after_inherited:
            continue
        if not stripped or stripped.startswith('//') or stripped == '{' or stripped == '}':
            continue

        # Variable assignments
        m = ASSIGN_RE.match(stripped)
        if m:
            field, value = m.group(1), m.group(2)
            result["fields"][field] = value

        # Attribute list
        m = ATTR_RE.search(stripped)
        if m:
            result["attributes"].append(m.group(1))

        # scr_skill_atr
        m = SKILL_ATR_RE.search(stripped)
        if m:
            result["skill_atr_key"] = m.group(1).strip('"\'')

    return result


def parse_other17(text: str) -> dict:
    """Extract stat formulas from Other_17 files."""
    result = {
        "has_event_inherited": bool(EVENT_INHERITED_RE.search(text)),
        "formulas": {},
        "raw_lines": 0,
    }
    lines = text.strip().split('\n')
    result["raw_lines"] = len([l for l in lines if l.strip() and not l.strip().startswith('//')])

    for m in MAP_REPLACE_RE.finditer(text):
        key, formula = m.group(1), m.group(2)
        result["formulas"][key] = formula

    return result


def parse_other13(text: str) -> dict:
    """Classify Other_13 (cast/trigger logic) by patterns."""
    result = {
        "has_event_inherited": bool(EVENT_INHERITED_RE.search(text)),
        "raw_lines": 0,
        "function_calls": [],
        "has_conditional": False,
        "checks_weapon": False,
        "checks_crit": False,
        "creates_effect": False,
        "creates_instance": False,
        "modifies_stats": False,
    }
    lines = text.strip().split('\n')
    result["raw_lines"] = len([l for l in lines if l.strip() and not l.strip().startswith('//')])

    # Collect all function calls
    calls = set()
    for m in FUNC_CALL_RE.finditer(text):
        calls.add(m.group(1))
    result["function_calls"] = sorted(calls)

    result["has_conditional"] = bool(re.search(r'\bif\b', text))
    result["checks_weapon"] = bool(re.search(r'weapon|scr_is_weapon_type', text, re.IGNORECASE))
    result["checks_crit"] = bool(re.search(r'crit_attack|is_crit', text))
    result["creates_effect"] = bool(re.search(r'scr_effect_create|scr_effect_update|scr_temp_effect', text))
    result["creates_instance"] = bool(re.search(r'instance_create', text))
    result["modifies_stats"] = bool(re.search(r'ds_map_replace|ds_map_add', text))

    return result


def main():
    if not DATAMINE.exists():
        print(f"ERROR: {DATAMINE} not found")
        return

    # ── Discover skill files ───────────────────────────────────
    all_files = {f.name: f for f in DATAMINE.iterdir() if f.suffix == '.gml'}

    # Active skills: o_skill_* but not o_skill_ico, o_skill_passive, o_skill_category, etc.
    # We use object_tree to get the real list
    tree_path = DATAMINE.parent / "meta" / "object_tree.json"
    tree = json.loads(tree_path.read_text(encoding="utf-8"))

    active_skills = set(tree.get("o_skill", []))
    # Remove non-leaf containers
    containers = {"o_skill_arcanistics", "o_skill_electromancy", "o_skill_geomancy",
                  "o_skill_pyromancy", "o_skill_swords", "o_skills_like",
                  "o_skill_category", "o_skill_ico", "o_skill_passive",
                  "o_skill_aoe_zone", "o_skill_aura_zone", "o_skill_aura_poison_smoke",
                  "o_skill_open_door"}
    active_skills -= containers
    # Also remove intermediaries that have children in tree
    active_skills = {s for s in active_skills if s not in tree}

    passive_skills = set(tree.get("o_skill_passive", []))
    passive_skills.discard("o_enemy_pass_skill")

    ico_skills = set(tree.get("o_skill_ico", []))

    print(f"Active skills: {len(active_skills)}")
    print(f"Passive skills: {len(passive_skills)}")
    print(f"Ico objects: {len(ico_skills)}")

    # ── Analyze Create_0 ──────────────────────────────────────
    active_creates = {}
    passive_creates = {}
    ico_creates = {}

    for skill in sorted(active_skills):
        fname = f"gml_Object_{skill}_Create_0.gml"
        if fname in all_files:
            active_creates[skill] = parse_create(all_files[fname].read_text(encoding="utf-8"))

    for skill in sorted(passive_skills):
        fname = f"gml_Object_{skill}_Create_0.gml"
        if fname in all_files:
            passive_creates[skill] = parse_create(all_files[fname].read_text(encoding="utf-8"))

    for skill in sorted(ico_skills):
        fname = f"gml_Object_{skill}_Create_0.gml"
        if fname in all_files:
            ico_creates[skill] = parse_create(all_files[fname].read_text(encoding="utf-8"))

    # ── Analyze Other_17 ──────────────────────────────────────
    active_other17 = {}
    passive_other17 = {}

    for skill in sorted(active_skills):
        fname = f"gml_Object_{skill}_Other_17.gml"
        if fname in all_files:
            active_other17[skill] = parse_other17(all_files[fname].read_text(encoding="utf-8"))

    for skill in sorted(passive_skills):
        fname = f"gml_Object_{skill}_Other_17.gml"
        if fname in all_files:
            passive_other17[skill] = parse_other17(all_files[fname].read_text(encoding="utf-8"))

    # ── Analyze Other_13 ──────────────────────────────────────
    active_other13 = {}
    passive_other13 = {}

    for skill in sorted(active_skills):
        fname = f"gml_Object_{skill}_Other_13.gml"
        if fname in all_files:
            active_other13[skill] = parse_other13(all_files[fname].read_text(encoding="utf-8"))

    for skill in sorted(passive_skills):
        fname = f"gml_Object_{skill}_Other_13.gml"
        if fname in all_files:
            passive_other13[skill] = parse_other13(all_files[fname].read_text(encoding="utf-8"))

    # ── Aggregate stats ────────────────────────────────────────
    # Field frequency in active Create_0
    active_field_freq = Counter()
    active_field_values = defaultdict(Counter)
    for data in active_creates.values():
        for field, value in data["fields"].items():
            active_field_freq[field] += 1
            active_field_values[field][value] += 1

    passive_field_freq = Counter()
    passive_field_values = defaultdict(Counter)
    for data in passive_creates.values():
        for field, value in data["fields"].items():
            passive_field_freq[field] += 1
            passive_field_values[field][value] += 1

    # Other_17 formula key frequency
    active_formula_freq = Counter()
    for data in active_other17.values():
        for key in data["formulas"]:
            active_formula_freq[key] += 1

    passive_formula_freq = Counter()
    for data in passive_other17.values():
        for key in data["formulas"]:
            passive_formula_freq[key] += 1

    # Other_13 pattern frequency
    active_13_patterns = {
        "has_conditional": 0,
        "checks_weapon": 0,
        "checks_crit": 0,
        "creates_effect": 0,
        "creates_instance": 0,
        "modifies_stats": 0,
        "empty_or_inherited_only": 0,
    }
    active_13_func_freq = Counter()
    for data in active_other13.values():
        if data["raw_lines"] <= 2:
            active_13_patterns["empty_or_inherited_only"] += 1
        for k in ["has_conditional", "checks_weapon", "checks_crit",
                   "creates_effect", "creates_instance", "modifies_stats"]:
            if data[k]:
                active_13_patterns[k] += 1
        for f in data["function_calls"]:
            active_13_func_freq[f] += 1

    passive_13_patterns = dict(active_13_patterns)
    for k in passive_13_patterns:
        passive_13_patterns[k] = 0
    passive_13_func_freq = Counter()
    for data in passive_other13.values():
        if data["raw_lines"] <= 2:
            passive_13_patterns["empty_or_inherited_only"] += 1
        for k in ["has_conditional", "checks_weapon", "checks_crit",
                   "creates_effect", "creates_instance", "modifies_stats"]:
            if data[k]:
                passive_13_patterns[k] += 1
        for f in data["function_calls"]:
            passive_13_func_freq[f] += 1

    # Other_13 line count distribution
    active_13_lines = [d["raw_lines"] for d in active_other13.values()]
    passive_13_lines = [d["raw_lines"] for d in passive_other13.values()]

    def line_distribution(lines):
        if not lines:
            return {}
        buckets = {"0-2": 0, "3-10": 0, "11-30": 0, "31-100": 0, "100+": 0}
        for n in lines:
            if n <= 2: buckets["0-2"] += 1
            elif n <= 10: buckets["3-10"] += 1
            elif n <= 30: buckets["11-30"] += 1
            elif n <= 100: buckets["31-100"] += 1
            else: buckets["100+"] += 1
        return buckets

    # ── Build output ───────────────────────────────────────────
    def top_values(field_values, field, n=5):
        return dict(field_values[field].most_common(n))

    output = {
        "summary": {
            "active_skill_count": len(active_skills),
            "passive_skill_count": len(passive_skills),
            "active_with_create": len(active_creates),
            "active_with_other17": len(active_other17),
            "active_with_other13": len(active_other13),
            "passive_with_create": len(passive_creates),
            "passive_with_other17": len(passive_other17),
            "passive_with_other13": len(passive_other13),
        },
        "active_create_fields": {
            field: {
                "count": count,
                "pct": round(100 * count / max(len(active_creates), 1)),
                "top_values": top_values(active_field_values, field),
            }
            for field, count in active_field_freq.most_common(30)
        },
        "passive_create_fields": {
            field: {
                "count": count,
                "pct": round(100 * count / max(len(passive_creates), 1)),
                "top_values": top_values(passive_field_values, field),
            }
            for field, count in passive_field_freq.most_common(30)
        },
        "active_other17_formulas": {
            key: count for key, count in active_formula_freq.most_common(30)
        },
        "passive_other17_formulas": {
            key: count for key, count in passive_formula_freq.most_common(30)
        },
        "active_other13": {
            "patterns": active_13_patterns,
            "line_distribution": line_distribution(active_13_lines),
            "top_functions": dict(active_13_func_freq.most_common(20)),
            "total_files": len(active_other13),
        },
        "passive_other13": {
            "patterns": passive_13_patterns,
            "line_distribution": line_distribution(passive_13_lines),
            "top_functions": dict(passive_13_func_freq.most_common(20)),
            "total_files": len(passive_other13),
        },
        "samples": {
            "active_creates": {k: v for k, v in list(active_creates.items())[:5]},
            "passive_creates": {k: v for k, v in list(passive_creates.items())[:5]},
            "active_other17": {k: v for k, v in list(active_other17.items())[:5]},
            "passive_other13": {k: v for k, v in list(passive_other13.items())[:5]},
        },
    }

    # ── Write output ───────────────────────────────────────────
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / "skill_space.json"
    out_path.write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nOutput: {out_path}")
    print(f"Active Create fields: {len(active_field_freq)} unique fields")
    print(f"Passive Create fields: {len(passive_field_freq)} unique fields")
    print(f"Active Other_17 formula keys: {len(active_formula_freq)} unique")
    print(f"Passive Other_17 formula keys: {len(passive_formula_freq)} unique")

    # Quick summary to stdout
    print("\n=== Active Create_0: Top 15 fields ===")
    for field, count in active_field_freq.most_common(15):
        pct = round(100 * count / len(active_creates))
        top = active_field_values[field].most_common(3)
        top_str = ", ".join(f"{v}({c})" for v, c in top)
        print(f"  {field:30s} {count:3d} ({pct:2d}%)  top: {top_str}")

    print("\n=== Passive Create_0: Top 15 fields ===")
    for field, count in passive_field_freq.most_common(15):
        pct = round(100 * count / len(passive_creates))
        top = passive_field_values[field].most_common(3)
        top_str = ", ".join(f"{v}({c})" for v, c in top)
        print(f"  {field:30s} {count:3d} ({pct:2d}%)  top: {top_str}")

    print("\n=== Active Other_17: Top formula keys ===")
    for key, count in active_formula_freq.most_common(15):
        print(f"  {key:30s} {count:3d}")

    print("\n=== Active Other_13: Patterns ===")
    for k, v in active_13_patterns.items():
        print(f"  {k:30s} {v:3d} / {len(active_other13)}")

    print(f"\n=== Active Other_13: Line distribution ===")
    for bucket, count in line_distribution(active_13_lines).items():
        print(f"  {bucket:10s} {count:3d}")

    print(f"\n=== Passive Other_13: Line distribution ===")
    for bucket, count in line_distribution(passive_13_lines).items():
        print(f"  {bucket:10s} {count:3d}")


if __name__ == "__main__":
    main()
