#!/usr/bin/env python3
"""Validate that all locale copy files match the English master.

Checks:
  1. Key parity — every locale has exactly the same user-facing key paths as en.json.
     Underscore-prefixed keys are developer metadata and are exempt (translators are
     told to add _verse_source / _badge_name_note / _brand_name_note under _samples).
  2. Variable parity — every string's {{variable}} set matches the English original.
  3. Brace hygiene — no orphan or malformed {{ }} in user-facing strings.
  4. Rendered length budgets — subject and preheader are measured AFTER substituting
     the sample values in fixtures.json, because a raw string full of long
     {{placeholders}} tells you nothing about what lands in the inbox. Width is counted
     in display columns, so CJK and Latin share one honest budget.

Exit code 0 = clean, 1 = problems found.
"""
import json
import pathlib
import unicodedata
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
COPY_DIR = ROOT / "copy"
FIXTURES = ROOT / "scripts" / "fixtures.json"
MASTER = "en"

# Inbox truncation ceilings, measured in DISPLAY COLUMNS on the RENDERED string.
# A CJK ideograph occupies two columns, a Latin letter one — counting raw characters
# would flag "Her Bible新增" (a short subject) as long, and pass a genuinely long
# all-ideograph one. One budget serves every script once width is measured properly.
SUBJECT_MAX_COLS = 58
PREHEADER_MAX_COLS = 110

VAR_RE = re.compile(r"\{\{(\w+)\}\}")
BRACE_RE = re.compile(r"\{\{|\}\}")


def is_meta(path: str) -> bool:
    """True if any segment of the key path is developer metadata."""
    return any(seg.startswith("_") for seg in path.split("."))


def walk(node, prefix=""):
    if isinstance(node, dict):
        for k, v in node.items():
            yield from walk(v, f"{prefix}.{k}" if prefix else k)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from walk(v, f"{prefix}[{i}]")
    else:
        yield prefix, node


def load(path):
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def render(text: str, values: dict) -> str:
    return VAR_RE.sub(lambda m: values.get(m.group(1), m.group(0)), text)


def cols(text: str) -> int:
    """Display width: East Asian Wide and Fullwidth glyphs take two columns."""
    return sum(2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1 for ch in text)


def main():
    fixtures = load(FIXTURES)
    master = load(COPY_DIR / f"{MASTER}.json")
    master_leaves = {k: v for k, v in walk(master) if not is_meta(k)}
    locales = sorted(p.stem for p in COPY_DIR.glob("*.json") if p.stem != MASTER)

    problems, warnings = [], []

    for locale in locales:
        try:
            data = load(COPY_DIR / f"{locale}.json")
        except json.JSONDecodeError as exc:
            problems.append(f"[{locale}] INVALID JSON: {exc}")
            continue

        leaves = {k: v for k, v in walk(data) if not is_meta(k)}
        values = fixtures.get(locale) or fixtures["latin"]

        for k in sorted(set(master_leaves) - set(leaves)):
            problems.append(f"[{locale}] MISSING KEY: {k}")
        for k in sorted(set(leaves) - set(master_leaves)):
            problems.append(f"[{locale}] UNEXPECTED KEY: {k}")

        for k, en_val in master_leaves.items():
            loc_val = leaves.get(k)
            if not isinstance(en_val, str) or not isinstance(loc_val, str):
                continue

            en_vars, loc_vars = set(VAR_RE.findall(en_val)), set(VAR_RE.findall(loc_val))
            if en_vars != loc_vars:
                problems.append(
                    f"[{locale}] VARIABLE MISMATCH at {k}: "
                    f"missing={sorted(en_vars - loc_vars)} extra={sorted(loc_vars - en_vars)}"
                )
            if len(BRACE_RE.findall(loc_val)) != len(VAR_RE.findall(loc_val)) * 2:
                problems.append(f"[{locale}] MALFORMED BRACES at {k}: {loc_val!r}")

            last = k.split(".")[-1]
            rendered = render(loc_val, values)
            width = cols(rendered)
            if last.startswith("subject") and width > SUBJECT_MAX_COLS:
                warnings.append(
                    f"[{locale}] subject renders at {width} cols "
                    f"(target <={SUBJECT_MAX_COLS}) — {k}\n"
                    f"           → {rendered}"
                )
            if last.startswith("preheader") and width > PREHEADER_MAX_COLS:
                warnings.append(
                    f"[{locale}] preheader renders at {width} cols "
                    f"(target <={PREHEADER_MAX_COLS}) — {k}"
                )

    n_strings = len([v for v in master_leaves.values() if isinstance(v, str)])
    print(f"Master: {MASTER}.json — {len(master['emails'])} emails, {n_strings} user-facing strings")
    print(f"Locales checked: {', '.join(locales)}\n")

    if problems:
        print("BLOCKING PROBLEMS")
        for p in problems:
            print("  " + p)
        print()
    else:
        print("Structure + variables: all locales aligned, no blocking problems.\n")

    if warnings:
        print(f"LENGTH WARNINGS ({len(warnings)}) — will truncate on some mobile clients, "
              f"not build-blocking:")
        for w in warnings:
            print("  " + w)
    else:
        print("Length budgets: all subjects and preheaders within target.")

    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
