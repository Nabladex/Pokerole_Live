#!/usr/bin/env python3
"""
Extract official English texts from EN_Pokerole Corebook v3.pdf and generate
lazy-loaded English overlay JSON files mapped 1:1 to canonical IDs in
public/data/*.json.

Usage:
    PYTHONPATH=/tmp/pylibs python3 scripts/extract_en_overlay.py \
        --pdf /tmp/EN_Pokerole_Corebook_v3.pdf \
        --report
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import pymupdf

ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DATA_DIR = ROOT_DIR / "public" / "data"
EN_OUT_DIR = PUBLIC_DATA_DIR / "en"
ENGINE_ABILITIES_TS = ROOT_DIR / "src" / "engine" / "abilities.ts"

# ---------------------------------------------------------------------------
# Explicit disambiguation tables (IT canonical id -> EN canonical name)
# Populated deterministically for entries that cannot be uniquely resolved
# from automated signals alone (e.g., identical stats + absent from learnsets).
# ---------------------------------------------------------------------------

ABILITY_EXPLICIT_MAP: dict[str, str] = {
    "maturazione": "Ripen",
    # Both `aura-guard` (Mega-Lucario Z Pokédex entry) and `ondascudo` (IT Abilitydex)
    # correspond to official EN Corebook v3.0 `Aura Guard` (p. 553).
    "ondascudo": "Aura Guard",
    "aura-guard": "Aura Guard",
}

MOVE_EXPLICIT_MAP: dict[str, str] = {
    "aiutare-un-altro": "Help Another",
    "difendi-un-alleato": "Cover an Ally",
    "maledizione-non-spettro": "Curse (Non-Ghost)",
}

# ---------------------------------------------------------------------------
# Text normalization helpers
# ---------------------------------------------------------------------------

ATTR_EN_MAP: dict[str, str] = {
    "strength": "strength",
    "str": "strength",
    "dexterity": "dexterity",
    "dex": "dexterity",
    "vitality": "vitality",
    "vit": "vitality",
    "special": "special",
    "sp": "special",
    "insight": "insight",
    "ins": "insight",
    "tough": "tough",
    "cool": "cool",
    "beauty": "beauty",
    "cute": "cute",
    "clever": "clever",
}

SKILL_EN_MAP: dict[str, str] = {
    "brawl": "brawl",
    "channel": "channel",
    "clash": "clash",
    "evasion": "evasion",
    "alert": "alert",
    "athletic": "athletic",
    "athletics": "athletic",
    "nature": "nature",
    "stealth": "stealth",
    "allure": "allure",
    "etiquette": "etiquette",
    "intimidate": "intimidate",
    "perform": "perform",
}

TYPE_EN_SET = {
    "Bug", "Dark", "Dragon", "Electric", "Fairy", "Fight", "Fighting",
    "Fire", "Flying", "Ghost", "Grass", "Ground", "Ice", "Normal",
    "Poison", "Psychic", "Rock", "Steel", "Water", "Typeless", "None",
}

TYPE_EN_NORM: dict[str, str] = {
    "bug": "Bug",
    "dark": "Dark",
    "dragon": "Dragon",
    "electric": "Electric",
    "fairy": "Fairy",
    "fight": "Fight",
    "fighting": "Fight",
    "fire": "Fire",
    "flying": "Flying",
    "ghost": "Ghost",
    "grass": "Grass",
    "ground": "Ground",
    "ice": "Ice",
    "normal": "Normal",
    "poison": "Poison",
    "psychic": "Psychic",
    "rock": "Rock",
    "steel": "Steel",
    "water": "Water",
    "typeless": "Normal",
    "none": "Normal",
}


def strip_accents_lower(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    no_acc = "".join(c for c in nfd if unicodedata.category(c) != "Mn")
    return no_acc.lower().strip()


def slugify(text: str) -> str:
    s = strip_accents_lower(text)
    s = s.replace("’", "'").replace("`", "'")
    s = re.sub(r"['\".,!?():]", "", s)
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")


def norm_key(text: str) -> str:
    s = strip_accents_lower(text)
    s = s.replace("’", "'").replace("‘", "'").replace("`", "'")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def alnum_key(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", strip_accents_lower(text))


def clean_text(text: str) -> str:
    if not text:
        return ""
    # Fix soft hyphens and PDF line-break hyphenations (word- \n word)
    t = text.replace("\u00ad", "")
    t = re.sub(r"([A-Za-z])-\s*\n\s*([a-z])", r"\1\2", t)
    t = t.replace("\r", " ").replace("\n", " ").replace("\t", " ")
    # Normalize curly quotes / dashes lightly while preserving readability
    t = t.replace("\u2018", "'").replace("\u2019", "'")
    t = t.replace("\u201c", '"').replace("\u201d", '"')
    # Collapse multiple spaces
    t = re.sub(r"\s+", " ", t).strip()
    # Fix accidental space before punctuation
    t = re.sub(r"\s+([.,;:!?])", r"\1", t)
    return t


def join_spans(spans: list[dict[str, Any]]) -> str:
    if not spans:
        return ""
    ordered = sorted(spans, key=lambda s: s["bbox"][0])
    parts: list[str] = []
    prev_x1: float | None = None
    for s in ordered:
        raw = s["text"]
        if not raw:
            continue
        x0, _, x1, _ = s["bbox"]
        if prev_x1 is not None and (x0 - prev_x1) > 1.8:
            if parts and not parts[-1].endswith(" ") and not raw.startswith(" "):
                parts.append(" ")
        parts.append(raw)
        prev_x1 = x1
    return clean_text("".join(parts))


def join_wrapped_lines(lines: list[str]) -> str:
    """Join PDF lines while repairing hyphenated line-wraps like 'Poké-' + 'mon'."""
    out = ""
    for line in lines:
        chunk = line.strip()
        if not chunk:
            continue
        if not out:
            out = chunk
            continue
        # Repair hyphenated word breaks at end of line (excluding intentional compound dashes like 'Fire-Type' or 'Non-Ranged')
        if out.endswith("-") and not out.endswith(" -") and chunk[0].islower():
            # Keep hyphen for well-known prefixes like Non-, One-, Two-, Multi-, Self-, All-, Half-, Full-
            if not re.search(r"\b(?:non|one|two|three|multi|self|all|half|full|mid|pre|post|re|co|in|out|up|down|well|fast|slow|high|low|long|short|close|far|double|triple|single|super|ultra|mega|giga|anti|counter|cross|auto)-$", out, re.IGNORECASE):
                out = out[:-1] + chunk
                continue
        out = out + " " + chunk
    return clean_text(out)


# ---------------------------------------------------------------------------
# 1. Extract EN Abilities (pp. 552 - 596)
# ---------------------------------------------------------------------------

def extract_en_abilities(doc: pymupdf.Document) -> list[dict[str, Any]]:
    abilities: list[dict[str, Any]] = []
    seen_names: set[str] = set()

    for pno in range(552, 597):
        page = doc[pno - 1]
        td = page.get_text("dict")

        title_items: list[tuple[float, str]] = []
        span_lines: list[tuple[float, str, float, str]] = []

        for block in td["blocks"]:
            if block["type"] != 0:
                continue
            for line in block["lines"]:
                left_spans = [
                    s for s in line["spans"]
                    if s["text"].strip() and s["bbox"][0] < 410
                ]
                if not left_spans:
                    continue
                txt = join_spans(left_spans)
                if not txt:
                    continue
                max_sz = max(s["size"] for s in left_spans)
                x0 = min(s["bbox"][0] for s in left_spans)
                y0 = line["bbox"][1]
                font = left_spans[0]["font"]

                if txt.isdigit() or txt in ("Abilities", "Pokémon", "Pokémon Abilities", "Abilitydex"):
                    continue
                if y0 < 55 and max_sz <= 16:
                    continue

                if max_sz >= 17.5 and x0 < 380 and y0 > 55:
                    title_items.append((y0, txt))
                else:
                    span_lines.append((y0, txt, max_sz, font))

        title_items.sort(key=lambda t: t[0])
        span_lines.sort(key=lambda l: l[0])

        for idx, (ty, name_en) in enumerate(title_items):
            next_ty = title_items[idx + 1][0] if idx + 1 < len(title_items) else 975.0
            body_lines = [
                l for l in span_lines
                if (ty + 14.0) <= l[0] < (next_ty - 6.0)
            ]

            paragraphs: list[list[str]] = []
            prev_y: float | None = None
            for ly, ltxt, _, _ in body_lines:
                if prev_y is None or (ly - prev_y) > 16.0:
                    paragraphs.append([ltxt])
                else:
                    paragraphs[-1].append(ltxt)
                prev_y = ly

            para_texts = [join_wrapped_lines(p) for p in paragraphs if join_wrapped_lines(p)]
            if len(para_texts) >= 2:
                desc_en = para_texts[0]
                eff_en = " ".join(para_texts[1:])
            elif len(para_texts) == 1:
                desc_en = ""
                eff_en = para_texts[0]
            else:
                desc_en = ""
                eff_en = ""

            nk = norm_key(name_en)
            if nk in seen_names:
                continue
            seen_names.add(nk)
            abilities.append({
                "name": name_en,
                "slug": slugify(name_en),
                "description": desc_en,
                "effect": eff_en,
                "page": pno,
            })

    return abilities


# ---------------------------------------------------------------------------
# 2. Extract EN Moves (pp. 456 - 545)
# ---------------------------------------------------------------------------

def parse_en_accuracy(raw: str) -> tuple[list[str], list[str]]:
    cleaned = clean_text(raw)
    attrs: list[str] = []
    skills: list[str] = []
    for tok in re.findall(r"[A-Za-z]+", cleaned):
        tl = tok.lower()
        if tl in ATTR_EN_MAP and ATTR_EN_MAP[tl] not in attrs:
            attrs.append(ATTR_EN_MAP[tl])
        elif tl in SKILL_EN_MAP and SKILL_EN_MAP[tl] not in skills:
            skills.append(SKILL_EN_MAP[tl])
    return attrs, skills


def parse_en_damage_pool(raw: str) -> tuple[list[str], int | None]:
    cleaned = clean_text(raw)
    attrs: list[str] = []
    for tok in re.findall(r"[A-Za-z]+", cleaned):
        tl = tok.lower()
        if tl in ATTR_EN_MAP and ATTR_EN_MAP[tl] not in attrs:
            attrs.append(ATTR_EN_MAP[tl])
    m = re.search(r"\+\s*(\d+)", cleaned)
    pwr = int(m.group(1)) if m else None
    return attrs, pwr


def extract_en_moves(doc: pymupdf.Document) -> list[dict[str, Any]]:
    moves: list[dict[str, Any]] = []
    seen_names: set[str] = set()

    row_bands = [
        (74.0, 244.0),
        (244.0, 412.0),
        (412.0, 580.0),
        (580.0, 748.0),
        (748.0, 945.0),
    ]
    col_bounds = [
        (10.0, 304.0),
        (304.0, 598.0),
    ]

    page_type_current: str | None = None

    for pno in range(456, 546):
        page = doc[pno - 1]
        td = page.get_text("dict")

        page_lines: list[tuple[float, float, float, str]] = []
        for block in td["blocks"]:
            if block["type"] != 0:
                continue
            for line in block["lines"]:
                spans = [s for s in line["spans"] if s["text"].strip()]
                if not spans:
                    continue
                y0 = line["bbox"][1]
                # Split spans if a single PDF line straddles the body/icon-box boundary
                # inside either column (left col boundary ~190, right col boundary ~484).
                groups: list[list[dict[str, Any]]] = []
                for s in sorted(spans, key=lambda sp: sp["bbox"][0]):
                    sx0 = s["bbox"][0]
                    if sx0 < 190.0:
                        bucket = 0
                    elif sx0 < 304.0:
                        bucket = 1
                    elif sx0 < 484.0:
                        bucket = 2
                    else:
                        bucket = 3
                    if not groups or groups[-1][0]["_bucket"] != bucket:
                        groups.append([{**s, "_bucket": bucket}])
                    else:
                        groups[-1].append({**s, "_bucket": bucket})
                for grp in groups:
                    txt = join_spans(grp)
                    if not txt:
                        continue
                    x0 = min(s["bbox"][0] for s in grp)
                    max_sz = max(s["size"] for s in grp)
                    page_lines.append((x0, y0, max_sz, txt))

        # Detect page header type (e.g. "Bug Moves")
        for x0, y0, sz, txt in page_lines:
            if y0 < 150 and sz >= 24:
                m_hdr = re.match(r"^([A-Za-z]+)\s+Moves$", txt)
                if m_hdr and m_hdr.group(1).lower() in TYPE_EN_NORM:
                    page_type_current = TYPE_EN_NORM[m_hdr.group(1).lower()]
            elif y0 < 50 and x0 < 60:
                tl = txt.lower().strip()
                if tl in TYPE_EN_NORM:
                    page_type_current = TYPE_EN_NORM[tl]

        for col_x0, col_x1 in col_bounds:
            for y_min, y_max in row_bands:
                cell_lines = [
                    l for l in page_lines
                    if col_x0 <= l[0] < col_x1 and y_min <= l[1] < y_max
                ]
                if not cell_lines:
                    continue

                ghost_exact = {
                    "Name",
                    "POWER",
                    "Move Description",
                    "Type:",
                    "Accuracy: D",
                    "Added Effect: None.",
                }
                move_desc_ys = [l[1] for l in cell_lines if clean_text(l[3]) == "Move Description"]
                move_desc_y = min(move_desc_ys) if move_desc_ys else None
                has_ghost = any(clean_text(l[3]) in ghost_exact for l in cell_lines)
                has_real_dmg = any(
                    clean_text(l[3]).lower().startswith("damage pool:")
                    and clean_text(l[3]) != "Damage Pool: -"
                    for l in cell_lines
                )

                filtered_cell: list[tuple[float, float, float, str]] = []
                seen_dp_dash = False
                for l in cell_lines:
                    cl = clean_text(l[3])
                    if cl in ghost_exact:
                        continue
                    if cl == "Damage Pool: -":
                        if has_ghost and has_real_dmg:
                            continue
                        if has_ghost and seen_dp_dash:
                            continue
                        seen_dp_dash = True
                    filtered_cell.append(l)
                cell_lines = filtered_cell

                full_text = "\n".join(l[3] for l in cell_lines)
                if "Type:" not in full_text or "Category:" not in full_text:
                    continue

                title_cands = [
                    l for l in cell_lines
                    if l[0] < col_x0 + 205
                    and l[3] not in ("POWER", "Name", "Move Description")
                    and not l[3].startswith((
                        "Type:", "Accuracy:", "ACTION ROLL:", "Damage Pool:", "Added Effect",
                    ))
                    and not re.fullmatch(r"[-*\d]+", l[3])
                    and l[2] >= 13.5
                ]
                if not title_cands:
                    if pno == 488 and re.search(r"not\s+Ghost-Type", full_text):
                        name_en = "Curse (Non-Ghost)"
                        title_y = y_min
                    else:
                        continue
                else:
                    title_cands.sort(key=lambda t: (-t[2], t[1]))
                    name_en = clean_text(title_cands[0][3])
                    title_y = title_cands[0][1]
                if name_en in ("Name", "POWER"):
                    continue

                icon_lines = [
                    (l[1], l[3])
                    for l in cell_lines
                    if l[0] >= col_x0 + 180
                ]
                body = sorted([l for l in cell_lines if l[0] < col_x0 + 180], key=lambda l: l[1])

                structured_lines: list[str] = []
                flavor_lines: list[str] = []
                saw_effect = False
                prev_y: float | None = None

                for lx, ly, lsz, ltxt in body:
                    if ltxt == name_en and abs(ly - title_y) < 3.0:
                        continue
                    if ltxt == "POWER":
                        continue
                    if ltxt.startswith("Added Effec"):
                        saw_effect = True
                    if saw_effect and prev_y is not None and (
                        (move_desc_y is not None and ly >= move_desc_y - 1.5)
                        or (ly - prev_y) > 16.0
                        or (ly >= y_min + 120 and (ly - prev_y) > 13.5)
                    ):
                        flavor_lines.append(ltxt)
                        prev_y = ly
                        continue
                    if flavor_lines:
                        flavor_lines.append(ltxt)
                    else:
                        structured_lines.append(ltxt)
                    prev_y = ly

                joined = join_wrapped_lines(structured_lines)
                flavor_en = join_wrapped_lines(flavor_lines)

                m_tc = re.search(
                    r"Type:\s*([A-Za-z]+)?\s*Category:\s*([A-Za-z/]+)",
                    joined,
                    re.IGNORECASE,
                )
                raw_type = (m_tc.group(1) or "") if m_tc else ""
                raw_cat = (m_tc.group(2) or "Support") if m_tc else "Support"

                move_type = TYPE_EN_NORM.get(raw_type.lower(), page_type_current or "Normal")
                cat_low = raw_cat.lower()
                if "phys" in cat_low:
                    category = "Physical"
                elif "spec" in cat_low:
                    category = "Special"
                else:
                    category = "Support"

                m_acc = re.search(
                    r"(?:Accuracy|ACTION ROLL)\s*:\s*(.*?)(?=\s*Damage\s+Pool\s*:)",
                    joined,
                    re.IGNORECASE,
                )
                acc_attrs, acc_skills = parse_en_accuracy(m_acc.group(1) if m_acc else "")

                m_dmg = re.search(
                    r"Damage\s+Pool\s*:\s*(.*?)(?=\s*Added\s+Effec[t]?\s*:)",
                    joined,
                    re.IGNORECASE,
                )
                dmg_raw = m_dmg.group(1).strip() if m_dmg else "-"
                dmg_attrs, p_from_dmg = parse_en_damage_pool(dmg_raw)

                m_eff = re.search(r"Added\s+Effec[t]?\s*:\s*(.*)$", joined, re.IGNORECASE)
                effect_en = clean_text(m_eff.group(1)) if m_eff else ""

                power = 0
                pwr_cands = [
                    ntxt for ny, ntxt in icon_lines
                    if ny <= y_min + 45 and re.fullmatch(r"\d+\*?", ntxt.strip())
                ]
                if category == "Support" and p_from_dmg is None:
                    power = 0
                elif has_ghost and p_from_dmg is not None:
                    power = p_from_dmg
                elif pwr_cands:
                    power = int(re.sub(r"\D", "", pwr_cands[0]))
                elif p_from_dmg is not None:
                    power = p_from_dmg

                # Extract chance dice count(s) from effect_en
                chance_dice = sorted(
                    int(m) for m in re.findall(r"Roll\s+(\d+)\s+Chance\s+Di(?:ce|e)", effect_en, re.IGNORECASE)
                )

                is_ranged = bool(re.search(r"\bRanged\b", effect_en, re.IGNORECASE)) and not bool(
                    re.search(r"\bNon-Ranged\b", effect_en, re.IGNORECASE)
                )

                nk = norm_key(name_en)
                if nk in seen_names:
                    continue
                seen_names.add(nk)
                moves.append({
                    "name": name_en,
                    "slug": slugify(name_en),
                    "type": move_type,
                    "category": category,
                    "power": power,
                    "accuracyAttributes": acc_attrs,
                    "accuracySkills": acc_skills,
                    "damageAttributes": dmg_attrs,
                    "isRanged": is_ranged,
                    "chanceDice": chance_dice,
                    "effect": effect_en,
                    "description": flavor_en,
                    "page": pno,
                })

    return moves


# ---------------------------------------------------------------------------
# 3. Extract EN Pokédex cross-reference (pp. 138 - 447)
# ---------------------------------------------------------------------------

def extract_en_pokedex_refs(
    doc: pymupdf.Document,
    en_abilities: list[dict[str, Any]],
    en_moves: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    ab_lookup: dict[str, str] = {}
    for ab in en_abilities:
        ab_lookup[norm_key(ab["name"])] = ab["name"]
        ab_lookup[alnum_key(ab["name"])] = ab["name"]
        ab_lookup[ab["slug"]] = ab["name"]

    mv_lookup: dict[str, str] = {}
    for mv in en_moves:
        mv_lookup[norm_key(mv["name"])] = mv["name"]
        mv_lookup[alnum_key(mv["name"])] = mv["name"]
        mv_lookup[mv["slug"]] = mv["name"]

    def resolve_en_ab(raw: str) -> str | None:
        for k in (norm_key(raw), alnum_key(raw), slugify(raw)):
            if k in ab_lookup:
                return ab_lookup[k]
        return None

    def resolve_en_mv(raw: str) -> str | None:
        for k in (norm_key(raw), alnum_key(raw), slugify(raw)):
            if k in mv_lookup:
                return mv_lookup[k]
        return None

    cards: list[dict[str, Any]] = []
    band_bounds = [(16.0, 252.0), (252.0, 489.0), (489.0, 727.0), (727.0, 975.0)]
    last_dex = 0

    for pno in range(138, 448):
        page = doc[pno - 1]
        td = page.get_text("dict")

        page_lines: list[tuple[float, float, float, float, float, str]] = []
        for b in td["blocks"]:
            if b["type"] != 0:
                continue
            for l in b["lines"]:
                spans = [s for s in l["spans"] if s["text"].strip()]
                if not spans:
                    continue
                txt = join_spans(spans)
                if not txt:
                    continue
                lx0, ly0, lx1, ly1 = l["bbox"]
                max_sz = max(s["size"] for s in spans)
                page_lines.append((lx0, ly0, lx1, ly1, max_sz, txt))

        for by0, by1 in band_bounds:
            band_lines = [l for l in page_lines if by0 <= (l[1] + l[3]) / 2.0 < by1]
            abil_lines = [l for l in band_lines if "Abilities" in l[5] or "Ability" in l[5]]
            if not abil_lines:
                continue

            abil_x0, abil_y0 = abil_lines[0][0], abil_lines[0][1]
            stats_on_left = abil_x0 < 300.0

            if stats_on_left:
                title_x_range = (10.0, 162.0)
                stats_x_range = (158.0, 300.0)
                move_cols = [
                    {"rango_x": (296.0, 326.0), "text_x": (325.0, 443.0)},
                    {"rango_x": (440.0, 472.0), "text_x": (471.0, 598.0)},
                ]
            else:
                title_x_range = (302.0, 452.0)
                stats_x_range = (448.0, 598.0)
                move_cols = [
                    {"rango_x": (14.0, 46.0), "text_x": (45.0, 164.0)},
                    {"rango_x": (160.0, 192.0), "text_x": (191.0, 306.0)},
                ]

            header_cands = [
                l for l in band_lines
                if title_x_range[0] <= l[0] < title_x_range[1]
                and by0 <= l[1] <= by0 + 50.0
                and l[4] >= 13.0
                and not l[5].startswith("Pokédex")
            ]
            if not header_cands:
                header_cands = [
                    l for l in band_lines
                    if title_x_range[0] <= l[0] < title_x_range[1]
                    and l[4] >= 14.0
                ]
            if not header_cands:
                continue
            header_cands.sort(key=lambda l: (-l[4], l[1]))
            top_cand = header_cands[0]
            same_row = sorted(
                [l for l in header_cands if abs(l[1] - top_cand[1]) <= 6.0],
                key=lambda l: l[0],
            )
            raw_title = clean_text(" ".join(l[5] for l in same_row))
            m_dex = re.match(r"^#(\d+)\s*(.+)$", raw_title)
            if m_dex:
                dex_num = int(m_dex.group(1))
                name = clean_text(m_dex.group(2))
                last_dex = dex_num
            else:
                name = clean_text(raw_title)
                mini_nums = [
                    int(m.group(1))
                    for l in band_lines
                    if stats_x_range[0] <= l[0] <= stats_x_range[1] and l[1] > by1 - 35
                    for m in [re.search(r"#(\d+)", l[5])] if m
                ]
                dex_num = mini_nums[-1] if mini_nums else last_dex
                last_dex = dex_num

            # Abilities
            evo_lines = [
                l for l in band_lines
                if stats_x_range[0] <= l[0] < stats_x_range[1]
                and l[1] > abil_y0 + 3.0
                and l[5].lower().startswith(("evolutive", "evolution", "evolves", "base hp", "suggested rank"))
            ]
            y_evo_start = min((l[1] for l in evo_lines), default=(abil_y0 + 28.0))
            ab_text_lines = sorted(
                [
                    l for l in band_lines
                    if stats_x_range[0] <= l[0] < stats_x_range[1]
                    and (abil_y0 - 0.5) <= l[1] < (y_evo_start - 1.5)
                    and l[4] < 16.5
                    and not re.match(
                        r"^(?:HP|Base|Suggested\s*Rank.*|Starter|Rookie|Beginner|Standard|Amateur|Ace|Pro|Master|Champion|\d+)\s*:?$",
                        l[5],
                        re.IGNORECASE,
                    )
                ],
                key=lambda l: (l[1], l[0]),
            )
            ab_raw = " ".join(l[5] for l in ab_text_lines)
            ab_raw = re.sub(r"Abilit(?:ies|y)\s*:\s*", "", ab_raw, flags=re.IGNORECASE).strip()

            en_ab_list: list[str] = []
            for chunk in re.split(r"[,/|&]", ab_raw):
                chunk = clean_text(chunk)
                if not chunk:
                    continue
                direct = resolve_en_ab(chunk)
                if direct:
                    if direct not in en_ab_list:
                        en_ab_list.append(direct)
                    continue
                for sp in re.split(r"\s+(?:and|or)\s+", chunk, flags=re.IGNORECASE):
                    aid = resolve_en_ab(sp)
                    if aid and aid not in en_ab_list:
                        en_ab_list.append(aid)

            # Learnset moves
            en_mv_list: list[str] = []
            type_prefix_re = re.compile(
                r"^(?:Bug|Dark|Dragon|Electric|Fairy|Fighting|Fight|Fire|Flying|Ghost|Grass|Ground|Ice|Normal|Poison|Psychic|Rock|Steel|Water)\s*",
                re.IGNORECASE,
            )
            for col in move_cols:
                rx0, rx1 = col["rango_x"]
                tx0, tx1 = col["text_x"]
                hdr_lines = [
                    l for l in band_lines
                    if rx0 <= l[0] <= tx1 and by0 <= l[1] <= by0 + 36.0
                    and ("Move" in l[5] or "Rank" in l[5] or "RANK" in l[5])
                ]
                tbl_top = (max(l[3] for l in hdr_lines) - 1.0) if hdr_lines else (by0 + 28.0)
                col_move_lines = sorted(
                    [
                        l for l in band_lines
                        if tx0 - 4.0 <= l[0] <= tx1
                        and tbl_top <= l[1] < by1 - 4.0
                        and l[4] <= 11.5
                    ],
                    key=lambda l: l[1],
                )
                for l in col_move_lines:
                    txt = clean_text(l[5])
                    m_name = resolve_en_mv(txt)
                    if not m_name:
                        stripped = type_prefix_re.sub("", txt).strip()
                        if stripped:
                            m_name = resolve_en_mv(stripped)
                    if m_name and m_name not in en_mv_list:
                        en_mv_list.append(m_name)

            cards.append({
                "dexNumber": dex_num,
                "name": name,
                "slug": slugify(name),
                "abilities": en_ab_list,
                "moves": en_mv_list,
            })

    return cards


# ---------------------------------------------------------------------------
# 4. Parse ABILITY_ID_ALIASES from src/engine/abilities.ts
# ---------------------------------------------------------------------------

def load_engine_ability_aliases() -> dict[str, str]:
    if not ENGINE_ABILITIES_TS.exists():
        return {}
    text = ENGINE_ABILITIES_TS.read_text(encoding="utf-8")
    m = re.search(r"const ABILITY_ID_ALIASES\s*:\s*Record<string,\s*string>\s*=\s*\{([\s\S]*?)\n\};", text)
    if not m:
        return {}
    aliases: dict[str, str] = {}
    for k, v in re.findall(r"['\"]([a-z0-9-]+)['\"]\s*:\s*['\"]([a-z0-9-]+)['\"]", m.group(1)):
        aliases[k] = v
    return aliases


# ---------------------------------------------------------------------------
# 5. Multi-signal IT <-> EN matching
# ---------------------------------------------------------------------------

def align_pokedex_cards(
    it_pokedex: list[dict[str, Any]],
    en_cards: list[dict[str, Any]],
) -> list[tuple[dict[str, Any], dict[str, Any]]]:
    """Align IT pokedex species with EN pokedex cards by (dexNumber, order/name)."""
    it_by_dex: dict[int, list[dict[str, Any]]] = defaultdict(list)
    en_by_dex: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for sp in it_pokedex:
        it_by_dex[int(sp.get("dexNumber", 0))].append(sp)
    for card in en_cards:
        en_by_dex[int(card.get("dexNumber", 0))].append(card)

    pairs: list[tuple[dict[str, Any], dict[str, Any]]] = []
    for dex, it_list in it_by_dex.items():
        en_list = en_by_dex.get(dex, [])
        if not en_list:
            continue
        if len(it_list) == len(en_list):
            for a, b in zip(it_list, en_list):
                pairs.append((a, b))
        else:
            # Match by slug/name first, then positional fallback
            used_en: set[int] = set()
            for sp in it_list:
                sp_slug = slugify(sp.get("name", ""))
                matched_idx: int | None = None
                for i, card in enumerate(en_list):
                    if i in used_en:
                        continue
                    if card["slug"] == sp_slug or alnum_key(card["name"]) == alnum_key(sp.get("name", "")):
                        matched_idx = i
                        break
                if matched_idx is not None:
                    used_en.add(matched_idx)
                    pairs.append((sp, en_list[matched_idx]))
    return pairs


def match_abilities(
    it_abilities: list[dict[str, Any]],
    en_abilities: list[dict[str, Any]],
    dex_pairs: list[tuple[dict[str, Any], dict[str, Any]]],
    engine_aliases: dict[str, str],
) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    en_by_name: dict[str, dict[str, Any]] = {ab["name"]: ab for ab in en_abilities}
    en_by_slug: dict[str, dict[str, Any]] = {ab["slug"]: ab for ab in en_abilities}
    en_by_alnum: dict[str, dict[str, Any]] = {alnum_key(ab["name"]): ab for ab in en_abilities}

    # Build co-occurrence matrix from aligned Pokédex cards
    cooc: dict[str, Counter[str]] = defaultdict(Counter)
    it_ab_species: dict[str, set[str]] = defaultdict(set)
    en_ab_species: dict[str, set[str]] = defaultdict(set)

    for sp, card in dex_pairs:
        sp_id = sp["id"]
        it_abs = list(sp.get("abilities") or [])
        en_abs = list(card.get("abilities") or [])
        for aid in it_abs:
            it_ab_species[aid].add(sp_id)
        for ename in en_abs:
            en_ab_species[ename].add(sp_id)
        if len(it_abs) == len(en_abs):
            for aid, ename in zip(it_abs, en_abs):
                cooc[aid][ename] += 3
        else:
            for aid in it_abs:
                for ename in en_abs:
                    cooc[aid][ename] += 1

    matched: dict[str, dict[str, Any]] = {}
    used_en: set[str] = set()

    # Pass 1: Explicit map + direct EN name / slug + engine aliases
    for ab in it_abilities:
        aid = ab["id"]
        target: dict[str, Any] | None = None
        if aid in ABILITY_EXPLICIT_MAP:
            target = en_by_name.get(ABILITY_EXPLICIT_MAP[aid])
        if target is None:
            for cand in (ab.get("name", ""), aid, engine_aliases.get(aid, "")):
                if not cand:
                    continue
                if cand in en_by_name:
                    target = en_by_name[cand]
                    break
                sl = slugify(cand)
                if sl in en_by_slug:
                    target = en_by_slug[sl]
                    break
                ak = alnum_key(cand)
                if ak in en_by_alnum:
                    target = en_by_alnum[ak]
                    break
        if target is not None and (aid in ABILITY_EXPLICIT_MAP or target["name"] not in used_en):
            matched[aid] = target
            used_en.add(target["name"])

    # Pass 2: Pokédex species co-occurrence (iterative greedy by Jaccard + positional cooc)
    for _ in range(3):
        remaining_it = [ab for ab in it_abilities if ab["id"] not in matched]
        candidates: list[tuple[float, str, str]] = []
        for ab in remaining_it:
            aid = ab["id"]
            it_set = it_ab_species.get(aid, set())
            if not it_set and not cooc.get(aid):
                continue
            for en_ab in en_abilities:
                ename = en_ab["name"]
                if ename in used_en:
                    continue
                en_set = en_ab_species.get(ename, set())
                inter = len(it_set & en_set)
                union = len(it_set | en_set)
                jacc = (inter / union) if union else 0.0
                c_score = cooc[aid].get(ename, 0)
                if inter > 0 or c_score > 0:
                    score = jacc * 100.0 + c_score * 2.0
                    candidates.append((score, aid, ename))
        candidates.sort(reverse=True)
        progressed = False
        for score, aid, ename in candidates:
            if aid in matched or ename in used_en:
                continue
            if score < 30.0:
                continue
            matched[aid] = en_by_name[ename]
            used_en.add(ename)
            progressed = True
        if not progressed:
            break

    unmatched_it = [ab for ab in it_abilities if ab["id"] not in matched]
    unused_en = [ab for ab in en_abilities if ab["name"] not in used_en]
    return matched, unmatched_it, unused_en


def match_moves(
    it_moves: list[dict[str, Any]],
    en_moves: list[dict[str, Any]],
    dex_pairs: list[tuple[dict[str, Any], dict[str, Any]]],
) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    en_by_name: dict[str, dict[str, Any]] = {mv["name"]: mv for mv in en_moves}
    en_by_slug: dict[str, dict[str, Any]] = {mv["slug"]: mv for mv in en_moves}
    en_by_alnum: dict[str, dict[str, Any]] = {alnum_key(mv["name"]): mv for mv in en_moves}

    it_mv_species: dict[str, set[str]] = defaultdict(set)
    en_mv_species: dict[str, set[str]] = defaultdict(set)
    pos_cooc: dict[str, Counter[str]] = defaultdict(Counter)

    for sp, card in dex_pairs:
        sp_id = sp["id"]
        it_mvs = [entry["moveId"] for entry in (sp.get("learnset") or []) if entry.get("moveId")]
        en_mvs = list(card.get("moves") or [])
        for mid in it_mvs:
            it_mv_species[mid].add(sp_id)
        for ename in en_mvs:
            en_mv_species[ename].add(sp_id)
        if len(it_mvs) == len(en_mvs):
            for mid, ename in zip(it_mvs, en_mvs):
                pos_cooc[mid][ename] += 1

    matched: dict[str, dict[str, Any]] = {}
    used_en: set[str] = set()

    # Pass 1: Explicit map + direct EN name/slug (must agree on type or be explicit)
    for mv in it_moves:
        mid = mv["id"]
        target: dict[str, Any] | None = None
        if mid in MOVE_EXPLICIT_MAP:
            target = en_by_name.get(MOVE_EXPLICIT_MAP[mid])
        if target is None:
            for cand in (mv.get("name", ""), mid):
                if not cand:
                    continue
                t = en_by_name.get(cand) or en_by_slug.get(slugify(cand)) or en_by_alnum.get(alnum_key(cand))
                if t is not None and t["type"] == mv.get("type"):
                    target = t
                    break
        if target is not None and target["name"] not in used_en:
            matched[mid] = target
            used_en.add(target["name"])

    def move_feature_score(it_mv: dict[str, Any], en_mv: dict[str, Any]) -> float:
        # Type and category are strong invariants
        if it_mv.get("type") != en_mv.get("type"):
            return -1e9
        score = 0.0
        if it_mv.get("category") == en_mv.get("category"):
            score += 20.0
        else:
            score -= 25.0

        if int(it_mv.get("power", 0)) == int(en_mv.get("power", 0)):
            score += 15.0
        else:
            score -= 10.0

        if set(it_mv.get("accuracyAttributes") or []) == set(en_mv.get("accuracyAttributes") or []):
            score += 8.0
        if set(it_mv.get("accuracySkills") or []) == set(en_mv.get("accuracySkills") or []):
            score += 8.0
        if set(it_mv.get("damageAttributes") or []) == set(en_mv.get("damageAttributes") or []):
            score += 6.0
        if bool(it_mv.get("isRanged")) == bool(en_mv.get("isRanged")):
            score += 4.0

        it_cd = sorted(int(c.get("dice", 0)) for c in (it_mv.get("chanceEffects") or []) if c.get("dice"))
        en_cd = en_mv.get("chanceDice") or []
        if it_cd and en_cd and it_cd == en_cd:
            score += 10.0

        mid = it_mv["id"]
        ename = en_mv["name"]
        it_set = it_mv_species.get(mid, set())
        en_set = en_mv_species.get(ename, set())
        if it_set and en_set:
            inter = len(it_set & en_set)
            union = len(it_set | en_set)
            jacc = inter / union
            score += jacc * 120.0
            if inter == 0:
                score -= 30.0
        elif not it_set and not en_set:
            score += 5.0
        else:
            score -= 15.0

        p_cnt = pos_cooc[mid].get(ename, 0)
        if p_cnt > 0:
            score += min(40.0, p_cnt * 8.0)

        return score

    # Pass 2: Iterative greedy matching by combined invariant + learnset score
    for threshold in (120.0, 80.0, 50.0, 35.0):
        remaining_it = [mv for mv in it_moves if mv["id"] not in matched]
        cands: list[tuple[float, str, str]] = []
        for mv in remaining_it:
            mid = mv["id"]
            best_scores: list[tuple[float, str]] = []
            for en_mv in en_moves:
                ename = en_mv["name"]
                if ename in used_en:
                    continue
                sc = move_feature_score(mv, en_mv)
                if sc >= threshold:
                    best_scores.append((sc, ename))
            best_scores.sort(reverse=True)
            if best_scores:
                top_sc, top_en = best_scores[0]
                # Margin check for lower thresholds
                second_sc = best_scores[1][0] if len(best_scores) > 1 else -999.0
                if threshold >= 80.0 or (top_sc - second_sc) >= 8.0:
                    cands.append((top_sc, mid, top_en))
        cands.sort(reverse=True)
        for sc, mid, ename in cands:
            if mid in matched or ename in used_en:
                continue
            matched[mid] = en_by_name[ename]
            used_en.add(ename)

    unmatched_it = [mv for mv in it_moves if mv["id"] not in matched]
    unused_en = [mv for mv in en_moves if mv["name"] not in used_en]
    return matched, unmatched_it, unused_en


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(description="Extract EN overlays from Pokérole Corebook v3.0 PDF.")
    parser.add_argument("--pdf", default="/tmp/EN_Pokerole_Corebook_v3.pdf", help="Path to EN Corebook PDF")
    parser.add_argument("--write", action="store_true", help="Write public/data/en/abilities.json and moves.json")
    parser.add_argument("--report", action="store_true", help="Print diagnostic matching report")
    args = parser.parse_args()

    pdf_path = Path(args.pdf)
    if not pdf_path.exists():
        print(f"ERROR: PDF not found at {pdf_path}", file=sys.stderr)
        return 1

    it_abilities = json.loads((PUBLIC_DATA_DIR / "abilities.json").read_text(encoding="utf-8"))
    it_moves = json.loads((PUBLIC_DATA_DIR / "moves.json").read_text(encoding="utf-8"))
    it_pokedex = json.loads((PUBLIC_DATA_DIR / "pokedex.json").read_text(encoding="utf-8"))
    engine_aliases = load_engine_ability_aliases()

    doc = pymupdf.open(str(pdf_path))
    en_abilities = extract_en_abilities(doc)
    en_moves = extract_en_moves(doc)
    en_cards = extract_en_pokedex_refs(doc, en_abilities, en_moves)
    dex_pairs = align_pokedex_cards(it_pokedex, en_cards)

    ab_matched, ab_unmatched, ab_unused = match_abilities(it_abilities, en_abilities, dex_pairs, engine_aliases)
    mv_matched, mv_unmatched, mv_unused = match_moves(it_moves, en_moves, dex_pairs)

    if args.report or not args.write:
        print(f"EN PDF extracted: {len(en_abilities)} abilities, {len(en_moves)} moves, {len(en_cards)} pokedex cards (aligned {len(dex_pairs)}/{len(it_pokedex)})")
        print(f"Abilities matched: {len(ab_matched)}/{len(it_abilities)} (unmatched IT: {len(ab_unmatched)}, unused EN: {len(ab_unused)})")
        if ab_unmatched:
            print("  Unmatched IT abilities:")
            for ab in ab_unmatched:
                print(f"    - {ab['id']} | {ab['nameIt']} | eff={ab['effectIt'][:70]}")
        if ab_unused:
            print("  Unused EN abilities:")
            for ab in ab_unused:
                print(f"    - {ab['name']} (p.{ab['page']}) | eff={ab['effect'][:70]}")

        print(f"Moves matched: {len(mv_matched)}/{len(it_moves)} (unmatched IT: {len(mv_unmatched)}, unused EN: {len(mv_unused)})")
        if mv_unmatched:
            print(f"  Unmatched IT moves ({len(mv_unmatched)}):")
            for mv in mv_unmatched[:60]:
                print(f"    - {mv['id']} | {mv['nameIt']} | {mv['type']}/{mv['category']}/P{mv['power']} | {mv['effectIt'][:65]}")
        if mv_unused:
            print(f"  Unused EN moves ({len(mv_unused)}):")
            for mv in mv_unused[:60]:
                print(f"    - {mv['name']} (p.{mv['page']}) | {mv['type']}/{mv['category']}/P{mv['power']} | {mv['effect'][:65]}")

    if args.write:
        EN_OUT_DIR.mkdir(parents=True, exist_ok=True)
        ab_out: dict[str, dict[str, str]] = {}
        for ab in it_abilities:
            aid = ab["id"]
            if aid not in ab_matched:
                continue
            en_ab = ab_matched[aid]
            entry: dict[str, str] = {"name": en_ab["name"]}
            if en_ab["description"]:
                entry["description"] = en_ab["description"]
            if en_ab["effect"]:
                entry["effect"] = en_ab["effect"]
            ab_out[aid] = entry

        mv_out: dict[str, dict[str, str]] = {}
        for mv in it_moves:
            mid = mv["id"]
            if mid not in mv_matched:
                continue
            en_mv = mv_matched[mid]
            entry = {"name": en_mv["name"]}
            if en_mv["effect"]:
                entry["effect"] = en_mv["effect"]
            if en_mv["description"]:
                entry["description"] = en_mv["description"]
            mv_out[mid] = entry

        ab_path = EN_OUT_DIR / "abilities.json"
        mv_path = EN_OUT_DIR / "moves.json"
        ab_bytes = json.dumps(ab_out, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        mv_bytes = json.dumps(mv_out, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        ab_path.write_bytes(ab_bytes)
        mv_path.write_bytes(mv_bytes)

        print(f"Wrote {ab_path.relative_to(ROOT_DIR)}: {len(ab_out)}/{len(it_abilities)} entries, {len(ab_bytes)} B raw, {len(gzip.compress(ab_bytes))} B gzip")
        print(f"Wrote {mv_path.relative_to(ROOT_DIR)}: {len(mv_out)}/{len(it_moves)} entries, {len(mv_bytes)} B raw, {len(gzip.compress(mv_bytes))} B gzip")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
