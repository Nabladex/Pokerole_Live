#!/usr/bin/env python3
"""
Extract complete Abilities, Moves, and Pokédex entries from the official
Italian Pokérole 3.0 Corebook PDF into public/data/*.json, preserving MVP
canonical IDs and validating 100% cross-file referential integrity.
"""

from __future__ import annotations

import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

try:
    import pymupdf
except ImportError:
    pymupdf = None  # type: ignore[assignment]

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"
PDF_CANDIDATES = [
    Path(os.environ.get("POKEROLE_PDF", "")) if os.environ.get("POKEROLE_PDF") else None,
    Path("/tmp/ITA_pinned.pdf"),
    Path("/tmp/ITA_Pokerole_Corebook_v3.pdf"),
]

# ---------------------------------------------------------------------------
# Canonical Mappings (Italian Corebook 3.0 -> App Schema)
# ---------------------------------------------------------------------------

TYPE_IT_TO_EN: dict[str, str] = {
    "normale": "Normal",
    "neutrale": "Normal",
    "coleottero": "Bug",
    "buio": "Dark",
    "drago": "Dragon",
    "elettro": "Electric",
    "folletto": "Fairy",
    "lotta": "Fight",
    "fuoco": "Fire",
    "volante": "Flying",
    "spettro": "Ghost",
    "erba": "Grass",
    "terra": "Ground",
    "ghiaccio": "Ice",
    "veleno": "Poison",
    "psico": "Psychic",
    "roccia": "Rock",
    "acciaio": "Steel",
    "acqua": "Water",
    # Occasional untranslated English tokens in PDF
    "normal": "Normal",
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
    "poison": "Poison",
    "psychic": "Psychic",
    "rock": "Rock",
    "steel": "Steel",
    "water": "Water",
    # Spanish / typo bleed in a few Pokédex learnset rows
    "agua": "Water",
    "folleto": "Fairy",
}

RANK_IT_TO_ID: dict[str, str] = {
    "iniziale": "starter",
    "starter": "starter",
    "principiante": "rookie",
    "rookie": "rookie",
    "standard": "standard",
    "avanzato": "advanced",
    "advanced": "advanced",
    "esperto": "expert",
    "expert": "expert",
    "asso": "ace",
    "ace": "ace",
    "maestro": "master",
    "master": "master",
    "campione": "champion",
    "champion": "champion",
}

ATTR_MAP: dict[str, str] = {
    "forza": "strength",
    "strength": "strength",
    "str": "strength",
    "destrezza": "dexterity",
    "dexterity": "dexterity",
    "dex": "dexterity",
    "vitalita": "vitality",
    "vitality": "vitality",
    "vit": "vitality",
    "speciale": "special",
    "special": "special",
    "spe": "special",
    "percezione": "insight",
    "insight": "insight",
    "per": "insight",
    "ins": "insight",
    "grinta": "tough",
    "tough": "tough",
    "classe": "cool",
    "cool": "cool",
    "bellezza": "beauty",
    "beauty": "beauty",
    "grazia": "cute",
    "cute": "cute",
    "acume": "clever",
    "clever": "clever",
    "volonta": "will",
    "punti volonta": "will",
    "will": "will",
}

SKILL_MAP: dict[str, str] = {
    "rissa": "brawl",
    "brawl": "brawl",
    "incanalare": "channel",
    "channel": "channel",
    "contrasto": "clash",
    "clash": "clash",
    "evasione": "evasion",
    "evasion": "evasion",
    "allerta": "alert",
    "alert": "alert",
    "atletica": "athletic",
    "athletic": "athletic",
    "athletics": "athletic",
    "natura": "nature",
    "nature": "nature",
    "furtivita": "stealth",
    "stealth": "stealth",
    "fascino": "charm",
    "charm": "charm",
    "etichetta": "etiquette",
    "etiquette": "etiquette",
    "ettiquete": "etiquette",
    "intimidire": "intimidate",
    "intimidate": "intimidate",
    "intimidazione": "intimidate",
    "esibire": "perform",
    "esibizione": "perform",
    "perform": "perform",
    "lancio": "throw",
    "throw": "throw",
    "medicina": "medicine",
    "medicine": "medicine",
    "scienza": "science",
    "science": "science",
    "storia": "lore",
    "conoscenze": "lore",
    "lore": "lore",
    "artigianato": "crafts",
    "crafts": "crafts",
    "empatia": "empathy",
    "empathy": "empathy",
}

STAT_MOD_MAP: dict[str, str] = {
    "forza": "strength",
    "strength": "strength",
    "destrezza": "dexterity",
    "dexterity": "dexterity",
    "speciale": "special",
    "special": "special",
    "difesa": "defense",
    "defense": "defense",
    "dif. sp": "spDefense",
    "difesa speciale": "spDefense",
    "dif sp": "spDefense",
    "dif.sp": "spDefense",
    "sp. defense": "spDefense",
    "sp defense": "spDefense",
    "precisione": "accuracy",
    "accuracy": "accuracy",
}

# Preserve exact Phase 1 MVP IDs and English names for backward compatibility
MVP_MOVES: dict[str, tuple[str, str]] = {
    "azione": ("tackle", "Tackle"),
    "ruggito": ("growl", "Growl"),
    "graffio": ("scratch", "Scratch"),
    "colpocoda": ("tail-whip", "Tail Whip"),
    "attacco rapido": ("quick-attack", "Quick Attack"),
    "turbosabbia": ("sand-attack", "Sand Attack"),
    "crescita": ("growth", "Growth"),
    "frustata": ("vine-whip", "Vine Whip"),
    "parassiseme": ("leech-seed", "Leech Seed"),
    "velenpolvere": ("poison-powder", "Poison Powder"),
    "foglielama": ("razor-leaf", "Razor Leaf"),
    "sonnifero": ("sleep-powder", "Sleep Powder"),
    "sintesi": ("synthesis", "Synthesis"),
    "braciere": ("ember", "Ember"),
    "muro di fumo": ("smokescreen", "Smokescreen"),
    "rogodenti": ("fire-fang", "Fire Fang"),
    "morso": ("bite", "Bite"),
    "lanciafiamme": ("flamethrower", "Flamethrower"),
    "lacerazione": ("slash", "Slash"),
    "pistolacqua": ("water-gun", "Water Gun"),
    "ritirata": ("withdraw", "Withdraw"),
    "bolle": ("bubble", "Bubble"),
    "protezione": ("protect", "Protect"),
    "idropulsar": ("water-pulse", "Water Pulse"),
    "raffica": ("gust", "Gust"),
    "attacco d'ala": ("wing-attack", "Wing Attack"),
    "aeroassalto": ("aerial-ace", "Aerial Ace"),
    "eterelama": ("air-slash", "Air Slash"),
    "trespolo": ("roost", "Roost"),
    "focalenergia": ("focus-energy", "Focus Energy"),
    "iperzanna": ("hyper-fang", "Hyper Fang"),
    "sgranocchio": ("crunch", "Crunch"),
    "tuonoshock": ("thunder-shock", "Thunder Shock"),
    "tuononda": ("thunder-wave", "Thunder Wave"),
    "scintilla": ("spark", "Spark"),
    "fulmine": ("thunderbolt", "Thunderbolt"),
}

MVP_ABILITIES: dict[str, tuple[str, str]] = {
    "erbaiuto": ("overgrow", "Overgrow"),
    "clorofilla": ("chlorophyll", "Chlorophyll"),
    "aiutofuoco": ("blaze", "Blaze"),
    "solarpotere": ("solar-power", "Solar Power"),
    "acquaiuto": ("torrent", "Torrent"),
    "copripioggia": ("rain-dish", "Rain Dish"),
    "sguardofermo": ("keen-eye", "Keen Eye"),
    "intricopiedi": ("tangled-feet", "Tangled Feet"),
    "fugafacile": ("run-away", "Run Away"),
    "dentistretti": ("guts", "Guts"),
    "statico": ("static", "Static"),
    "parafulmine": ("lightning-rod", "Lightning Rod"),
}

# Explicit aliases for known PDF typos / untranslated learnset / ability strings
MOVE_NAME_ALIASES: dict[str, str] = {
    "drago claw": "dragartigli",
    "vasterngia": "vastenergia",
    "attacco d’ala": "attacco d'ala",
    "colpo d’ancora": "colpo d'ancora",
    "palla ombra": "pallaombra",
    "pallaombra": "pallaombra",
    "turbofuoco": "turbofuoco",
    "fiammapatto": "fiammapatto",
    "erbapatto": "erbapatto",
    "acquapatto": "acquapatto",
    "triple axel": "triplo axel",
    "double hit": "doppiosmash",
    "stomp": "pestone",
    "crush claw": "tritartigli",
    "razor wind": "ventagliente",
    "sonic boom": "sonicboom",
    "rage": "ira",
    "bide": "pazienza",
    "skull bash": "capocciata",
    "constrict": "limitazione",
    "comet punch": "cometapugno",
    "karate chop": "colpokarate",
    "doubleslap": "doppiasberla",
    "submission": "sottomissione",
    "rolling kick": "calciorullo",
    "jump kick": "calciosalto",
    "high jump kick": "calcinvolo",
    "dragon rage": "ira di drago",
    "meditate": "meditazione",
    "barrier": "barriera",
    "sharpen": "affilata",
    "conversion 2": "conversione 2",
    "sketch": "schizzo",
    "spider web": "ragnatela",
    "mind reader": "leggimente",
    "nightmare": "incubo",
    "foresight": "preveggenza",
    "odor sleuth": "segugio",
    "miracle eye": "miracolvista",
    "trump card": "asso",
    "wring out": "strizzata",
    "punishment": "punizione",
    "lucky chant": "fortuncanto",
    "me first": "precedenza",
    "natural gift": "dononaturale",
    "magnet bomb": "bombagnete",
    "heart stamp": "cuorestampo",
    "steamroller": "rulloduro",
    "Synchronoise": "sincrumore",
    "synchronoise": "sincrumore",
    "rototiller": "aracampo",
    "ion deluge": "pioggiaplasma",
    "spotlight": "riflettore",
    "hidden power": "introforza",
    "return": "ritorno",
    "frustration": "frustrazione",
    "pursuit": "inseguimento",
    "heal bell": "rintoccasana",
    "refresh": "rinfrescata",
    "assist": "assistente",
    "snatch": "scippo",
    "camouflage": "camuffamento",
    "signal beam": "segnoraggio",
    "wake up slap": "svegliopacca",
    "wake-up slap": "svegliopacca",
    "feint attack": "finta",
    "smelling salts": "maniereforti",
    "silver wind": "ventargenteo",
    "mud sport": "fangata",
    "water sport": "docciascudo",
    "psycho boost": "psicoslancio",
    "heal block": "anticura",
    "embargo": "embargo",
    "captivate": "incanto",
    "chatter": "schiamazzo",
    "flame burst": "pirolancio",
    "bestow": "cediregalo",
    "ally switch": "cambiaposto",
    "quash": "spintone",
    "hold hands": "manonellamano",
    "celebrate": "auguri",
    "happy hour": "cuccagna",
    "ion-deluge": "pioggiaplasma",
    "stridor": "stridio",
    "double team": "doppioteam",
    "sand attack": "turbosabbia",
    "quick attack": "attacco rapido",
    "tail whip": "colpocoda",
    "thunder wave": "tuononda",
    "thunder shock": "tuonoshock",
    "vine whip": "frustata",
    "leech seed": "parassiseme",
    "poison powder": "velenpolvere",
    "sleep powder": "sonnifero",
    "razor leaf": "foglielama",
    "wing attack": "attacco d'ala",
    "aerial ace": "aeroassalto",
    "air slash": "eterelama",
    "hyper fang": "iperzanna",
    "focus energy": "focalenergia",
    "water gun": "pistolacqua",
    "water pulse": "idropulsar",
    "acidoobomba": "acidobomba",
    "boomburst": "ondaboato",
    "meteor beam": "raggiometeora",
    "grudge": "rancore",
    "facade": "facciata",
    "tickle": "solletico",
    "movimiento sismico": "movimento sismico",
    "retraccion": "ritirata",
    "charge": "sottocarica",
    "goccia vitalet": "goccia vitale",
    "ferrorullo ic": "ferrorullo",
    "mazzuolegno r": "mazzuolegno",
    "camuffamento w": "camuffamento",
    "rimonta c": "rimonta",
    "franna": "frana",
    "circle throw": "ribaltiro",
    "brutal swing": "vorticolpo",
    "octolock": "tentacolock",
    "topsy-turvy": "sottosopra",
    "teatime": "ora del te",
    "decorate": "decorazione",
    "doodle": "ricalco",
}

ABILITY_NAME_ALIASES: dict[str, str] = {
    "sguardofermo": "sguardofermo",
    "intricopiedi": "intricopiedi",
    "fugafacile": "fugafacile",
    "dentistretti": "dentistretti",
    "parafulmine": "parafulmine",
    "solarpotere": "solarpotere",
    "copripioggia": "copripioggia",
    "erbaiuto": "erbaiuto",
    "aiutofuoco": "aiutofuoco",
    "acquaiuto": "acquaiuto",
    "clorofilla": "clorofilla",
    "statico": "statico",
    "sand force": "silicoforza",
    "aerilate": "pellecielo",
    "victory star": "vittorstella",
    "elettro surge": "elettrogenesi",
    "electric surge": "elettrogenesi",
    "aura guard": "ondascudo",
}

EXTRA_ABILITIES: list[dict[str, Any]] = [
    {
        "id": "aura-guard",
        "name": "Aura Guard",
        "nameIt": "Ondascudo",
        "descriptionIt": "Abilità speciale di Mega-Lucario Z: padroneggia l'aura per schermarsi e occultare la propria presenza in lotta.",
        "effectIt": "Riduci di 2 i Danni inflitti a questo Pokémon da tutte le Mosse Fisiche da Mischia.",
    }
]

ALL_ATTRIBUTES_CANONICAL = [
    "strength",
    "dexterity",
    "vitality",
    "special",
    "insight",
    "tough",
    "cool",
    "beauty",
    "cute",
    "clever",
    "will",
]

ALL_SKILLS_CANONICAL = sorted(set(SKILL_MAP.values()))


def norm_key(text: str) -> str:
    """Normalize Italian string for case/accent/apostrophe-insensitive matching."""
    s = unicodedata.normalize("NFKC", text or "")
    s = s.replace("’", "'").replace("‘", "'").replace("`", "'")
    s = s.replace("–", "-").replace("—", "-")
    s = re.sub(r"\s+:", ":", s)
    s = " ".join(s.split()).strip().lower()
    return s


def strip_accents_lower(text: str) -> str:
    s = norm_key(text)
    nfkd = unicodedata.normalize("NFKD", s)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def slugify(text: str) -> str:
    s = strip_accents_lower(text)
    s = s.replace("'", "")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "item"


def clean_text(text: str) -> str:
    s = unicodedata.normalize("NFKC", text or "")
    s = s.replace("’", "'").replace("‘", "'").replace("\u00a0", " ")
    s = re.sub(r"\s+:", ":", s)
    # Fix soft line-break hyphenation from PDF extraction
    s = re.sub(r"(?<=[a-zàèéìòù])-\s+(?=[a-zàèéìòù])", "", s, flags=re.IGNORECASE)
    s = " ".join(s.split()).strip()
    return s


def join_spans(spans: list[dict[str, Any]]) -> str:
    parts: list[str] = []
    prev_end: float | None = None
    for s in spans:
        txt = s["text"]
        if not txt.strip():
            if parts and not parts[-1].endswith(" "):
                parts.append(" ")
            prev_end = s["bbox"][2]
            continue
        x0, _, x1, _ = s["bbox"]
        if (
            prev_end is not None
            and (x0 - prev_end) > 1.2
            and not (parts and parts[-1].endswith((" ", "\t", "\n")))
            and not txt.startswith((" ", ":", ",", ".", ";"))
        ):
            parts.append(" ")
        parts.append(txt)
        prev_end = x1
    return clean_text("".join(parts))


def find_pdf_path() -> Path:
    for cand in PDF_CANDIDATES:
        if cand and cand.is_file():
            return cand
    raise FileNotFoundError(
        "ITA_Pokerole Corebook v3.pdf not found. Set POKEROLE_PDF or download to /tmp/ITA_pinned.pdf."
    )


# ---------------------------------------------------------------------------
# 1. ABILITYDEX EXTRACTION (pp. 552 - 596)
# ---------------------------------------------------------------------------

ABILITY_STRAY_PREFIX_RE = re.compile(r"^Quando colpisce\s+(?=Il Pokémon\b)")
ABILITY_CLOSING_BANNER_RE = re.compile(
    r"(?:E questo conclude la sezione|dedicata all['’]Abilit[àa]dex!?)",
    re.IGNORECASE,
)
ABILITY_TYPO_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bVenotincoda\b"), "Venotincoda"),
    (re.compile(r"\bno possono\b", re.IGNORECASE), "no possono"),
    (re.compile(r"\bparegglio\b", re.IGNORECASE), "paregglio"),
    (re.compile(r"\binfiggono\b", re.IGNORECASE), "infiggono"),
    (re.compile(r"\balle Bruciatura\b", re.IGNORECASE), "alle Bruciatura"),
    (re.compile(r"\bda suo Avversari\b", re.IGNORECASE), "da suo Avversari"),
    (re.compile(r"\balcun Strumento\b", re.IGNORECASE), "alcun Strumento"),
    (re.compile(r"\bPokemon\b"), "Pokemon"),
    (re.compile(r"\s+,"), "space before comma"),
)
ABILITY_PLACEHOLDER_EFFECT_RE = re.compile(
    r"scheda Pokédex.*pag\.\s*\d+",
    re.IGNORECASE,
)
ABILITY_ENGLISH_PROSE_RE = re.compile(
    r"\b(?:This Pokémon|The Pokémon|At the end of the Round|Roll \d+ Chance Dice|"
    r"Anyone emitting|Status Ailment|Damage Pool|Non-Ranged Physical Moves|"
    r"It may confiscate)\b",
    re.IGNORECASE,
)
ABILITY_EFFECT_STARTER_RE = re.compile(
    r"^(?:"
    r"Solo [A-ZÀ-Ü]|"
    r"La Penalità da Dolore\b|"
    r"Riduc[ei] di \d+|"
    r"Aumenta di \d+|"
    r"Ogni volta che\b|"
    r"Questo Pokémon (?:riceve|ruba|è immune|può|ottiene|non può|non subisce|infligge|ignora)\b|"
    r"Se (?:un|una|il|la|lo|l'|questo|quest[ie])\b|"
    r"Mentre (?:il|la|è)\b|"
    r"Una volta per\b|"
    r"La prima volta che\b|"
    r"All(?:a Fine|['’]Inizio) del Round\b|"
    r"Quando questo Pokémon\b|"
    r"Gli avversari\b|"
    r"Inverti\b|"
    r"Ignora\b|"
    r"Nega\b|"
    r"Tira \d+ Dadi\b"
    r")"
)
ABILITY_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-ZÀ-Ü“\"(])")


def _is_italic_spans(spans: list[dict[str, Any]]) -> bool:
    """Return True when the majority of non-whitespace characters in spans are italic."""
    italic_chars = 0
    total_chars = 0
    for span in spans:
        txt = (span.get("text") or "").strip()
        if not txt:
            continue
        weight = len(txt)
        total_chars += weight
        font_lower = str(span.get("font") or "").lower()
        flags = int(span.get("flags") or 0)
        if "italic" in font_lower or "oblique" in font_lower or bool(flags & 2):
            italic_chars += weight
    return total_chars > 0 and (italic_chars * 2) >= total_chars


def _split_single_paragraph_ability_text(text: str) -> tuple[str, str]:
    """Split a single-block ability text into (descriptionIt, effectIt) on sentence boundaries."""
    cleaned = clean_text(text)
    if not cleaned:
        return "", ""

    sentences = [s.strip() for s in ABILITY_SENTENCE_SPLIT_RE.split(cleaned) if s.strip()]
    if len(sentences) < 2:
        return cleaned, cleaned

    # Prefer the first sentence (after sentence 0) that begins with a mechanical rule starter
    for idx in range(1, len(sentences)):
        if ABILITY_EFFECT_STARTER_RE.match(sentences[idx]):
            return clean_text(" ".join(sentences[:idx])), clean_text(" ".join(sentences[idx:]))

    # Fallback: keep first sentence as flavor description and remaining sentences as effect
    return clean_text(sentences[0]), clean_text(" ".join(sentences[1:]))


def split_ability_body_lines(
    body_lines: list[tuple[float, str, float, str, bool]],
    name_it: str,
) -> tuple[str, str]:
    """Separate ability flavor description from mechanical effect using font style, gaps, and sentence fallback."""
    if not body_lines:
        fallback = f"Abilità {name_it}."
        return fallback, fallback

    # 1. Prefer italic-to-regular style transition (Corebook flavor text is italic, rules are regular)
    if body_lines[0][4]:
        first_regular_idx = next(
            (i for i, line in enumerate(body_lines) if not line[4]),
            None,
        )
        if first_regular_idx is not None and first_regular_idx > 0:
            desc_it = clean_text(" ".join(line[1] for line in body_lines[:first_regular_idx]))
            eff_it = clean_text(" ".join(line[1] for line in body_lines[first_regular_idx:]))
            if desc_it and eff_it:
                return desc_it, eff_it

    # 2. Fall back to vertical gap grouping (> 18pt)
    paragraphs: list[list[str]] = []
    prev_y: float | None = None
    for ly, ltxt, _lsz, _font, _is_italic in body_lines:
        if prev_y is None or (ly - prev_y) > 18.0:
            paragraphs.append([ltxt])
        else:
            paragraphs[-1].append(ltxt)
        prev_y = ly

    para_texts = [clean_text(" ".join(p)) for p in paragraphs if clean_text(" ".join(p))]
    if len(para_texts) >= 2:
        return para_texts[0], clean_text(" ".join(para_texts[1:]))
    if len(para_texts) == 1:
        return _split_single_paragraph_ability_text(para_texts[0])

    fallback = f"Abilità {name_it}."
    return fallback, fallback


def validate_abilities(abilities: list[dict[str, Any]]) -> list[str]:
    """Validate extracted abilities for unsplit text, duplicate descriptions, typos, placeholders, and English leakage."""
    errors: list[str] = []
    seen_descriptions: dict[str, str] = {}

    for ab in abilities:
        ab_id = ab.get("id", "<unknown>")
        desc = clean_text(ab.get("descriptionIt", ""))
        eff = clean_text(ab.get("effectIt", ""))

        if not desc:
            errors.append(f"Ability {ab_id} has empty descriptionIt")
        if not eff:
            errors.append(f"Ability {ab_id} has empty effectIt")
        if desc and eff and desc == eff:
            errors.append(f"Ability {ab_id} has identical descriptionIt and effectIt (unsplit text)")

        desc_key = norm_key(desc)
        if desc_key:
            prev_id = seen_descriptions.get(desc_key)
            if prev_id is not None and prev_id != ab_id:
                errors.append(
                    f"Ability {ab_id} duplicates descriptionIt of {prev_id}"
                )
            else:
                seen_descriptions[desc_key] = ab_id

        if ABILITY_STRAY_PREFIX_RE.search(desc):
            errors.append(f"Ability {ab_id} descriptionIt contains stray PDF prefix: {desc[:60]!r}")

        if ABILITY_PLACEHOLDER_EFFECT_RE.search(eff):
            errors.append(f"Ability {ab_id} effectIt contains page-reference placeholder: {eff!r}")

        for field_name, value in (("descriptionIt", desc), ("effectIt", eff)):
            if ABILITY_CLOSING_BANNER_RE.search(value):
                errors.append(
                    f"Ability {ab_id} {field_name} contains Abilitydex closing banner: {value[-80:]!r}"
                )
            for typo_re, typo_label in ABILITY_TYPO_PATTERNS:
                if typo_re.search(value):
                    errors.append(f"Ability {ab_id} {field_name} contains typo {typo_label!r}")
            if ABILITY_ENGLISH_PROSE_RE.search(value):
                errors.append(
                    f"Ability {ab_id} {field_name} contains untranslated English text: {value[:80]!r}"
                )

    return errors


def extract_abilities(doc: pymupdf.Document) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    abilities: list[dict[str, Any]] = []
    used_ids: set[str] = set()
    norm_to_ability: dict[str, dict[str, Any]] = {}

    for pno in range(552, 597):
        page = doc[pno - 1]
        td = page.get_text("dict")

        title_items: list[tuple[float, str]] = []
        span_lines: list[tuple[float, str, float, str, bool]] = []  # (y0, text, sz, font, is_italic)

        for block in td["blocks"]:
            if block["type"] != 0:
                continue
            for line in block["lines"]:
                # Filter spans cleanly by span x0 < 410 so right-side icon captions never leak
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
                is_italic = _is_italic_spans(left_spans)

                if txt.isdigit() or txt in ("Abilità", "Pokémon", "Abilità Pokémon"):
                    continue
                if ABILITY_CLOSING_BANNER_RE.search(txt):
                    continue
                if y0 < 55 and max_sz <= 16:
                    continue

                if max_sz >= 17.5 and x0 < 380 and y0 > 55:
                    title_items.append((y0, txt))
                else:
                    span_lines.append((y0, txt, max_sz, font, is_italic))

        title_items.sort(key=lambda t: t[0])
        span_lines.sort(key=lambda l: l[0])

        for idx, (ty, name_it) in enumerate(title_items):
            next_ty = title_items[idx + 1][0] if idx + 1 < len(title_items) else 975.0
            body_lines = [
                l for l in span_lines
                if (ty + 14.0) <= l[0] < (next_ty - 6.0)
            ]

            desc_it, eff_it = split_ability_body_lines(body_lines, name_it)

            key = norm_key(name_it)
            if key in MVP_ABILITIES:
                ab_id, ab_en = MVP_ABILITIES[key]
            else:
                base_slug = slugify(name_it)
                ab_id = base_slug
                n = 2
                while ab_id in used_ids:
                    ab_id = f"{base_slug}-{n}"
                    n += 1
                ab_en = name_it

            used_ids.add(ab_id)
            entry = {
                "id": ab_id,
                "name": ab_en,
                "nameIt": name_it,
                "descriptionIt": desc_it,
                "effectIt": eff_it,
            }
            abilities.append(entry)
            norm_to_ability[key] = entry
            norm_to_ability[strip_accents_lower(name_it)] = entry
            norm_to_ability[re.sub(r"[^a-z0-9]", "", strip_accents_lower(name_it))] = entry

    for extra in EXTRA_ABILITIES:
        if extra["id"] not in used_ids:
            used_ids.add(extra["id"])
            abilities.append(extra)
            ek = norm_key(extra["nameIt"])
            norm_to_ability.setdefault(ek, extra)
            norm_to_ability.setdefault(strip_accents_lower(extra["nameIt"]), extra)
            norm_to_ability.setdefault(
                re.sub(r"[^a-z0-9]", "", strip_accents_lower(extra["nameIt"])),
                extra,
            )

    abilities.sort(key=lambda a: strip_accents_lower(a["nameIt"]))
    return abilities, norm_to_ability


# ---------------------------------------------------------------------------
# 2. MOVEDEX EXTRACTION (pp. 456 - 545)
# ---------------------------------------------------------------------------

def parse_attr_or_skill_tokens(raw: str, lookup: dict[str, str], default: list[str]) -> list[str]:
    cleaned = clean_text(raw)
    cleaned = cleaned.split(".")[0].split(",")[0].strip()
    parts = re.split(r"[/|,]|\bo\b|\bor\b", cleaned, flags=re.IGNORECASE)
    found: list[str] = []
    for part in parts:
        p = strip_accents_lower(part)
        p = re.sub(r"[^a-z\s.]", " ", p).strip()
        p = " ".join(p.split())
        if not p:
            continue
        if p in lookup:
            mapped = lookup[p]
            if mapped not in found:
                found.append(mapped)
        else:
            # Try token match inside phrase
            for k, v in sorted(lookup.items(), key=lambda x: -len(x[0])):
                if re.search(rf"\b{re.escape(k)}\b", p):
                    if v not in found:
                        found.append(v)
                    break
    return found if found else list(default)


def parse_accuracy_field(acc_raw: str) -> tuple[list[str], list[str], str | None]:
    acc_str = clean_text(acc_raw)
    if acc_str in ("-", "—", ""):
        return ["dexterity"], ["brawl"], None

    # Corebook v3.0 ITA missing-social accuracy pools (e.g. "Punti Bellezza mancanti",
    # "Punti Bellezzamancanti", "Punti Classe mancanti" — pp. 494, 506, 539).
    acc_low = strip_accents_lower(acc_str)
    if "mancanti" in acc_low:
        social_patterns: list[tuple[str, str]] = [
            (r"bellezz", "beauty"),
            (r"classe", "cool"),
            (r"grinta", "tough"),
            (r"grazia", "cute"),
            (r"acume", "clever"),
        ]
        for pat, attr_key in social_patterns:
            if re.search(pat, acc_low):
                return [attr_key], [], "missing_social"

    # Multi-branch format: e.g. "Speciale + Incanalare / Forza + Rissa*"
    if acc_str.count("+") > 1 and "/" in acc_str:
        attrs: list[str] = []
        skills: list[str] = []
        for branch in acc_str.split("/"):
            if "+" not in branch:
                continue
            b_left, b_right = branch.split("+", 1)
            for attr in parse_attr_or_skill_tokens(b_left, ATTR_MAP, []):
                if attr not in attrs:
                    attrs.append(attr)
            for skill in parse_attr_or_skill_tokens(b_right, SKILL_MAP, []):
                if skill not in skills:
                    skills.append(skill)
        if not attrs:
            attrs = parse_attr_or_skill_tokens(acc_str, ATTR_MAP, ["dexterity"])
        if not skills:
            skills = parse_attr_or_skill_tokens(acc_str, SKILL_MAP, ["brawl"])
        return attrs, skills, None

    # Typical format: "Attr1/Attr2 + Skill1/Skill2" or "Attr"
    if "+" in acc_str:
        left, right = acc_str.split("+", 1)
        attrs = parse_attr_or_skill_tokens(left, ATTR_MAP, [])
        skills = parse_attr_or_skill_tokens(right, SKILL_MAP, [])
        if not attrs:
            # Sometimes "Special + ..." or "Skill + Attr"
            attrs = parse_attr_or_skill_tokens(acc_str, ATTR_MAP, ["dexterity"])
        if not skills:
            skills = parse_attr_or_skill_tokens(acc_str, SKILL_MAP, ["brawl"])
        return attrs, skills, None

    # Single token or attribute-only form (e.g. "Volontà" on Preghiera Vitale [p. 514])
    attrs = parse_attr_or_skill_tokens(acc_str, ATTR_MAP, [])
    skills = parse_attr_or_skill_tokens(acc_str, SKILL_MAP, [])
    if attrs and not skills:
        return attrs, [], None
    if not attrs and not skills:
        return ["dexterity"], ["alert"], None
    return attrs or ["dexterity"], skills, None


VALID_DAMAGE_ATTRS = ("strength", "dexterity", "vitality", "special", "insight")


def parse_move_category(raw_cat: str) -> str:
    cat_low = strip_accents_lower(raw_cat)
    primary = cat_low.split("/", 1)[0].strip()
    if "fisic" in primary or "phys" in primary:
        return "Physical"
    if "special" in primary:
        return "Special"
    if "support" in primary:
        return "Support"
    if "fisic" in cat_low or "phys" in cat_low:
        return "Physical"
    if "special" in cat_low:
        return "Special"
    return "Support"


def parse_damage_attributes(dmg_raw: str, category: str) -> list[str] | None:
    if category not in ("Physical", "Special"):
        return None
    left = clean_text(dmg_raw).split("+", 1)[0]
    if category == "Physical":
        attrs = parse_attr_or_skill_tokens(left, ATTR_MAP, ["strength"])
        valid_phys = [a for a in attrs if a in VALID_DAMAGE_ATTRS]
        return valid_phys or ["strength"]
    attrs = parse_attr_or_skill_tokens(left, ATTR_MAP, [])
    valid_spec = [a for a in attrs if a in VALID_DAMAGE_ATTRS]
    if not valid_spec or valid_spec == ["special"]:
        return None
    return valid_spec


def extract_power_from_damage_pool(dmg_raw: str) -> int | None:
    m = re.search(r"\+\s*(\d+)", dmg_raw or "")
    if m:
        return int(m.group(1))
    return None


FLAT_DAMAGE_REDUCTION_RE = re.compile(
    r"\briduc(?:e|ono|ere)\s+(?:(?:di\s+)?\d+\s+(?:i\s+)?dann[oi]|(?:i\s+|il\s+)dann[oi]\s+(?:di\s+\d+|ricevut[oi]|subit[oi]|inflitt[oi]))\b",
)

MOVE_CATEGORY_SPECIAL_RE = re.compile(
    r"\b(?:(?:moss[ae]|attacc(?:o|hi))\s+(?:di\s+tipo\s+[a-z]+\s+)?(?:(?:fisic[aeoi]|di\s+danno)\s+(?:o|e|&)\s+)?special[ei]|fisic[aeoi]\s+(?:o|e|&)\s+special[ei])\b",
)

EFFETTO_LINE_RE = re.compile(
    r"^(?:ef+et+[oi]\s+ag+iuntiv[oi]|added\s+effect)\b",
    re.IGNORECASE,
)

EFFETTO_EXTRACT_RE = re.compile(
    r"(?:ef+et+[oi]\s+ag+iuntiv[oi]|added\s+effect)\s*:?\s*(.*)$",
    re.IGNORECASE,
)


def extract_effect_text(name_it: str, joined: str) -> str:
    """Extract Effetto Aggiuntivo text, failing loudly instead of substituting a stub."""
    m_eff = EFFETTO_EXTRACT_RE.search(joined)
    if m_eff:
        effect_it = clean_text(m_eff.group(1))
        if effect_it:
            return effect_it
    msg = (
        f"Missing or malformed 'Effetto Aggiuntivo' header for move "
        f"'{name_it}': {joined!r}"
    )
    print(f"ERROR: {msg}", file=sys.stderr)
    raise ValueError(msg)


MOVE_ABBREV_END_RE = re.compile(r"(?:\b(?:es|pag|ecc|p)|S\.T\.A\.B)\.$", re.IGNORECASE)

# Unambiguous Italian mechanical rule markers that may spill into flavorIt on multi-paragraph cards
LEAKED_RULE_SENTENCE_RE = re.compile(
    r"^\*"
    r"|\bFuori dalla Lotta\b"
    r"|\bPer l['’]Intera Durata\b"
    r"|\bper [lL]['’]Intera Scena\b"
    r"|\bSe (?:il|un) Bersaglio\b"
    r"|^Non ha effetto\."
    r"|\bIgnora\b"
    r"|\bI Pokémon Tipo (?:Buio|Acciaio|Acqua|Fuoco|Erba|Elettro|Ghiaccio|Terra|Roccia|Volante|Psico|Coleottero|Veleno|Spettro|Drago|Folletto|Lotta|Normale)\b"
    r"|\bQuesta Mossa (?:può|piò) essere utilizzata solo se\b"
    r"|\bnon viene curat[oa] tramite questo effetto\b"
    r"|\bAumenta di \d+ la Potenza\b",
)

# Mechanical rule sentence detector for splitting trailing narrative prose out of concatenated effectIt
MECHANICAL_RULE_SENTENCE_RE = re.compile(
    r"^\*"
    r"|\bFuori dalla Lotta\b"
    r"|\bPer (?:l['’]Intera|Tutta la) Durata\b"
    r"|\bper [lL]['’]Intera Scena\b"
    r"|\bResto della Scena\b"
    r"|\bSe (?:il Bersaglio|un Bersaglio|il Meteo|il Pokémon dimentica|l['’](?:Utilizzatore|Avversario|Alleato)|qualcosa|nessun|eseguito|ha successo|questa Mossa|il bersaglio viene ritirato|il suo unico Tipo)\b"
    r"|^Non ha effetto\."
    r"|\bIgnora\b|\bignoralo\b"
    r"|\b(?:Tira|Lancia) \d+ Dad|\bTira (?:un numero di Dadi|la sua Lealtà|Lealtà)\b"
    r"|\bDad[oi] (?:Opportunità|Extra|di Danno|Danno|Offensivi)\b"
    r"|\bFino a \d+(?: Dadi)? possono essere (?:aggiunti|rimossi)\b"
    r"|\bRiserva d(?:i|ei) Dann"
    r"|\bPunt[oi] (?:Volontà|di Classe)\b"
    r"|\b(?:Aumenta|Riduce) di \d+\b|\bRiduce \d+ Danni\b|\bRiduce la Volontà\b"
    r"|\b(?:Bersaglio Singolo|Su Sé Stesso|Mossa ad Area|Bersaglia|A Distanza|Danno Letale|Danno Continuo|Danno Neutrale|Danno Super Efficace|Mossa Esclusiva|Mossa Caricata|Ricarica Necessaria|Fuori Tiro|Bassa Precisione|Inevitabile|Critico Elevato|Brutto Colpo|Contraccolpo|Reazione \d|Azione Doppia|Azione Tripla|Azioni Successive|Sostituzione dell['’]Utilizzatore|Cura Semplice|Cura Completa)\b"
    r"|\b(?:Tipo Proiettile|Tipo Suono|Tipo Pugno|Tipo Taglio|Tipo Vento|Tipo Scudo|Trappole all['’]Entrata|Campo di Forza|Campo di Lotta|Campo attivo|Stadio Finale di Evoluzione|Discrezione del Narratore|Durata (?:di )?\d+ Round)\b"
    r"|\bS\.T\.A\.B\.|\bVedi (?:i dettagli a )?pag\."
    r"|\b(?:Condizion[ei] di Stato|Problem[ai] di Stato|Bruciatura|Congelamento|Paralisi|Avvelenamento|Avvelenat[oi]|Tentennare|Confondere|Addormenta|Sviene|Svenire|Svenuto|Schivare|Contrastare|Contrastata|Contrasto|Evasione|Iniziativa|Lealtà|PS\b|Round\b)"
    r"|\b(?:Attiva il Meteo|Meteo (?:Pioggia|Sole Cocente|Tempesta|Neve|Bufera))\b"
    r"|\b(?:Cura i Problemi|Cura tutti i Problemi|recupera \d+ PS|recuperano \d+ PS|recupera PS|Fai recuperare conoscenza|Spendi \d+ Punto|spendi \d+ Punto|spende tutti i Punti)\b"
    r"|\b(?:Rimuove|Rimuovi|Azzera|Scambia ogni|Cambia il Tipo)\b"
    r"|\b(?:non può essere Contrastat|non termina|fallisce|utilizzata solo se|sono colpiti da questa Mossa|non sono colpiti|può essere usat[ao]|può essere accumulat|colpisce ugualmente|senza immunità|senza giovarne|diventa Fisica|Tiri di Precisione|Attributi|Abilità Esclusive|non può essere curato|non deve essere per forza|Scegli quale è più conveniente|Effetti Aggiuntivi|dimentica questa Mossa|rinunciare completamente|ricevono Denaro|ripete l['’]esatta sequenza|deve aver prima svolto|ha 1 Azione|possono Schivare|può resistere tirando|può terminare|ruba tutti gli Aumenti|ha già ricevuto del Danno|perde il (?:proprio )?Tipo|hanno [Pp]otenza 0|può far Tentennare)\b",
)


def normalize_move_text(text: str) -> str:
    """Normalize recurring OCR/translation typos in Italian move rules and flavor text."""
    s = clean_text(text)
    s = re.sub(r"\bpiò\b", "può", s)
    s = re.sub(r"\bPiò\b", "Può", s)
    s = re.sub(r"\band\b", "e", s)
    return s


def _split_move_sentences(text: str) -> list[str]:
    """Split move text into sentences while respecting abbreviations, parentheses, and quotes."""
    text = text.strip()
    if not text:
        return []
    # Handle rank-payout table endings lacking a trailing period (e.g. Corsa all'Oro)
    text = re.sub(r"(Asso o più\s*-\s*1000)\s+(Il Pokémon\b)", r"\1\n\2", text)
    parts: list[str] = []
    cur: list[str] = []
    tokens = re.split(r"(\s+)", text)
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok == "\n":
            sentence = "".join(cur).strip()
            if sentence:
                parts.append(sentence)
            cur = []
            i += 1
            continue
        cur.append(tok)
        if not tok.isspace() and i + 2 < len(tokens):
            nxt = tokens[i + 2]
            ends_punct = bool(re.search(r'(?:[.!?][”"\'\)]?|[”"])$', tok))
            if ends_punct and not tok.endswith("...") and not MOVE_ABBREV_END_RE.search(tok):
                joined_cur = "".join(cur)
                if joined_cur.count("(") <= joined_cur.count(")"):
                    if re.match(r'^[*“"A-ZÀÈÉÌÒÙ]', nxt):
                        parts.append(joined_cur.strip())
                        cur = []
                        i += 2
                        continue
            elif tok == "S.T.A.B." and re.match(r"^[A-ZÀÈÉÌÒÙ]", nxt):
                joined_cur = "".join(cur)
                if joined_cur.count("(") <= joined_cur.count(")"):
                    parts.append(joined_cur.strip())
                    cur = []
                    i += 2
                    continue
        i += 1
    rem = "".join(cur).strip()
    if rem:
        parts.append(rem)
    return parts


def rebalance_effect_and_flavor(effect_it: str, flavor_it: str) -> tuple[str, str]:
    """Rebalance effectIt and flavorIt after vertical PDF grouping.

    - Normalizes recurring OCR/translation artifacts ('piò' -> 'può', standalone 'and' -> 'e').
    - Pulls leading mechanical rule sentences that spilled into flavorIt back into effectIt.
    - Splits trailing narrative flavor prose out of effectIt when vertical gaps failed to break.
    - Preserves single-sentence stub entries untouched without inventing flavorIt.
    """
    eff_sents = _split_move_sentences(normalize_move_text(effect_it))
    flv_sents = _split_move_sentences(normalize_move_text(flavor_it))

    while flv_sents and LEAKED_RULE_SENTENCE_RE.search(flv_sents[0]):
        eff_sents.append(flv_sents.pop(0))

    if not flv_sents and len(eff_sents) > 1:
        split_idx = len(eff_sents)
        while split_idx > 1 and not MECHANICAL_RULE_SENTENCE_RE.search(eff_sents[split_idx - 1]):
            split_idx -= 1
        if split_idx < len(eff_sents):
            flv_sents = eff_sents[split_idx:]
            eff_sents = eff_sents[:split_idx]

    return " ".join(eff_sents), " ".join(flv_sents)


def parse_stat_change_phrase(phrase: str, target_hint: str | None = None) -> list[dict[str, Any]]:
    """Parse Italian stat change sentence like 'Aumenta di 1 la Forza e la Difesa dell'Utilizzatore'."""
    s = strip_accents_lower(phrase)
    changes: list[dict[str, Any]] = []

    # Ignore flat damage-reduction clauses (e.g. Shield moves: "Riduce 3 Danni ... da una Mossa Fisica o Speciale")
    if FLAT_DAMAGE_REDUCTION_RE.search(s):
        return changes

    # Ignore random-stat clauses (e.g. Acupressione: "Aumenta casualmente di 1 ...")
    if re.search(r"\baument\w*\s+casualmente\b", s):
        return changes

    is_up = bool(re.search(r"\b(aumenta|aumentano|aumentare|incrementa|incrementare)\b", s))
    is_down = bool(re.search(r"\b(riduce|riducono|ridurre|diminuisce|diminuiscono|diminuire|abbassa|abbassare|cala|calare)\b", s))
    m_acc_penalty = re.search(
        r"\brimuov(?:e|i|ono|ere)\s+(\d+)\s+success[oi]\s+(?:da|a)\s+tutti\s+i\s+tiri\s+(?:di\s+)?precisione\b",
        s,
    )
    if not (is_up or is_down or m_acc_penalty):
        return changes

    if m_acc_penalty and not (is_up or is_down):
        # Skip incoming-attack evasion/cover clauses targeting the user (e.g. Barricata)
        if re.search(r"che\s+bersagliano\s+(?:l['’])?utilizzatore", s):
            return []
        amt = max(1, min(5, int(m_acc_penalty.group(1))))
        if target_hint:
            target = target_hint
        elif re.search(r"bersagli|avversari|nemico|nemici|colpiti", s):
            target = "foe"
        elif re.search(r"utilizzatore|se stesso|propri[ao]|sua\b|suo\b", s):
            target = "self"
        else:
            target = "foe"
        return [{"target": target, "stat": "accuracy", "delta": -amt}]

    sign = 1 if is_up and not is_down else -1
    if is_up and is_down:
        # Handle clause by clause if needed
        sign = -1 if re.search(r"\b(riduce|ridurre)\b", s[:30]) else 1

    m_num = re.search(r"(?:di|per)\s+(\d+)", s)
    amt = int(m_num.group(1)) if m_num else 1
    amt = max(1, min(3, amt))

    if target_hint:
        target = target_hint
    elif re.search(r"utilizzatore|se stesso|propri[ao]|sua\b|suo\b", s):
        target = "self"
    elif re.search(r"bersagli|avversari|nemico|nemici|colpiti", s):
        target = "foe"
    else:
        target = "self" if sign > 0 else "foe"

    def _amount_for_pos(text: str, pos: int) -> int:
        preceding = list(re.finditer(r"(?:di|per)\s+(\d+)", text[:pos]))
        val = int(preceding[-1].group(1)) if preceding else amt
        return max(1, min(3, val))

    # Match ordered stat names (difesa speciale / dif. sp before difesa)
    found_stats: list[tuple[str, int]] = []
    # Mask out "dif. sp." / "difesa speciale" before matching "difesa" or "speciale"
    m_spdef = re.search(r"dif(?:esa)?\.?\s*sp(?:eciale)?\.?", s)
    if m_spdef:
        found_stats.append(("spDefense", _amount_for_pos(s, m_spdef.start())))
        s_masked = re.sub(r"dif(?:esa)?\.?\s*sp(?:eciale)?\.?", " __MASK__ ", s)
    else:
        s_masked = s

    # Mask out move-category phrases (e.g. "Mossa Fisica o Speciale", "Mossa Speciale")
    # before matching standalone "speciale" as a stat name
    s_masked = MOVE_CATEGORY_SPECIAL_RE.sub(" __CAT__ ", s_masked)

    m_def = re.search(r"\bdifes[ae]\b", s_masked)
    if m_def:
        found_stats.append(("defense", _amount_for_pos(s_masked, m_def.start())))
    m_str = re.search(r"\bforza\b", s_masked)
    if m_str:
        found_stats.append(("strength", _amount_for_pos(s_masked, m_str.start())))
    m_dex = re.search(r"\bdestrezza\b", s_masked)
    if m_dex:
        found_stats.append(("dexterity", _amount_for_pos(s_masked, m_dex.start())))
    m_spe = re.search(r"\bspeciale\b", s_masked)
    if m_spe:
        found_stats.append(("special", _amount_for_pos(s_masked, m_spe.start())))
    m_acc = re.search(r"\bprecisione\b", s_masked)
    if m_acc and not re.search(r"bassa precisione", s_masked):
        found_stats.append(("accuracy", _amount_for_pos(s_masked, m_acc.start())))

    for st, st_amt in found_stats:
        changes.append({"target": target, "stat": st, "delta": sign * st_amt})
    return changes


def parse_status_from_text(clause: str) -> str | None:
    s = strip_accents_lower(clause)
    if re.search(r"tentenn", s):
        return "flinch"
    if re.search(r"bruciatur\w*\s*(?:di\s*)?3", s):
        return "burn3"
    if re.search(r"bruciatur\w*\s*(?:di\s*)?2", s):
        return "burn2"
    if re.search(r"bruciatur|scotta", s):
        return "burn1"
    if re.search(r"paraliz", s):
        return "paralysis"
    if re.search(r"intossic|avvelenament\w*\s*grav|gravemente\s+avvelenat\w*|avvelen\w*\s+gravemente", s):
        return "badlyPoisoned"
    if re.search(r"avvelen", s):
        return "poison"
    if re.search(r"addorment|sonno", s):
        return "sleep"
    if re.search(r"confond|confus", s):
        return "confusion"
    if re.search(r"congel|gela", s):
        return "frozen"
    if re.search(r"infatuat\w*", s):
        return "infatuation"
    return None


def parse_move_mechanics(
    name_it: str,
    move_type: str,
    category: str,
    effect_it: str,
    icon_lines: list[tuple[float, str]],
) -> dict[str, Any]:
    eff_clean = clean_text(effect_it)
    eff_low = strip_accents_lower(eff_clean)

    mech: dict[str, Any] = {}

    # Target parsing
    if re.search(r"tutti i nemici|bersagli[ao]?\s+tutti\s+gli\s+avversari", eff_low):
        target = "allFoes"
    elif re.search(r"tutti gli alleati|bersagli[ao]\s+(?:l['’]utilizzatore\s+e\s+)?(?:tutti\s+)?gli\s+alleati", eff_low):
        target = "allies"
    elif re.search(r"mossa ad area|tutti in campo|l'intera arena", eff_low):
        target = "area"
    elif (
        re.search(r"su se stesso|bersaglio se stesso|bersaglia l'utilizzatore", eff_low)
        or "su sé" in eff_clean.lower()
        or re.search(r"^cura\s", eff_low)
    ):
        target = "self"
    elif re.match(r"^(?:bersaglio\s+singolo|bersaglia\s+avversario\s+casuale)\b", eff_low):
        target = "single"
    elif re.search(r"bersaglia il campo|sul campo|meteo|lato dell'utilizzatore|lato dell'avversario|\btrappol[ae]\b", eff_low):
        target = "battlefield"
    elif re.search(r"un alleato|bersaglia un alleato", eff_low):
        target = "ally"
    else:
        target = "single"
    mech["target"] = target

    # Split sentences cleanly for unconditional/chance parsing
    sentences = [s.strip() for s in re.split(r"(?<=[.!;])\s+", eff_clean) if s.strip()]

    # Low Accuracy (only from explicit "Bassa Precisione <N>" text)
    low_acc = 0
    m_la = re.search(r"bassa precisione\s*(\d+)", eff_low)
    if m_la:
        low_acc = int(m_la.group(1))
    if low_acc > 0:
        mech["lowAccuracy"] = low_acc

    # Critical / Never Miss / Flags
    if category != "Support" and re.search(r"critico elevato|alto critico", eff_low):
        mech["highCritical"] = True
    if re.search(r"\bbrutto\s+colpo\b", eff_low):
        mech["alwaysCritical"] = True
    if low_acc == 0 and any(
        re.fullmatch(r"(?:inevitabile|non sbaglia mai|infallibile)[.!;]?", strip_accents_lower(sent))
        for sent in sentences
    ):
        mech["neverMiss"] = True
    if category == "Special" or re.search(r"a distanza", eff_low):
        mech["isRanged"] = True
    if re.search(r"tipo morso|\bmorso\b", eff_low) and name_it.lower() != "morso" or norm_key(name_it) in ("morso", "rogodenti", "fulmindenti", "gelodenti", "sgranocchio", "iperzanna", "velenodenti", "psicorzanna", "branchiomorso", "morsicatura"):
        if re.search(r"tipo morso|mossa morso|\bmorso\.", eff_low) or norm_key(name_it) in ("morso", "rogodenti", "fulmindenti", "gelodenti", "sgranocchio", "iperzanna"):
            mech["isBite"] = True
    if re.search(r"tipo taglio|mossa taglio", eff_low):
        mech["isCutter"] = True
    eff_for_sound = re.sub(r'[“"«][^”"»]*[”"»]', "", eff_low)
    if re.search(r"(?:tipo|mossa)\s+(?:sonor|suon)", eff_for_sound) or norm_key(name_it) in (
        "boato",
        "confidenza",
        "dracofonia",
        "psicorumore",
    ):
        mech["isSound"] = True
    if re.search(r"(?:tipo|mossa)\s+pugno", eff_low) or norm_key(name_it) in ("palmoforza",):
        mech["isPunch"] = True
    if re.search(r"tipo\s+proiettil|mossa\s+proiettil", eff_low):
        mech["isBullet"] = True
    if re.search(r"tipo polver|mossa polver", eff_low):
        mech["isPowder"] = True
    if re.search(r"tipo vento|mossa vento", eff_low) or norm_key(name_it) in (
        "scacciabruma",
        "ventargenteo",
    ):
        mech["isWind"] = True
    # Exclude conditional "diventa Danno Letale" clauses (e.g. anti-Dynamax moves pp. 457, 459, 472)
    eff_for_lethal = re.sub(
        r"\bdivent\w*\s+(?:danno\s+letale|danni\s+letali|letale)\b",
        "",
        eff_low,
    )
    if category != "Support" and re.search(r"danno letale|danni letali|\bletale\b", eff_for_lethal):
        mech["isLethal"] = True

    # Reactions & Shields
    m_late = re.search(r"reazione tardiva\s*(\d+)", eff_low)
    m_reac = re.search(r"reazione\s*(\d+)", eff_low)
    if m_late:
        mech["lateReaction"] = int(m_late.group(1))
    if m_reac:
        mech["reaction"] = int(m_reac.group(1))

    if category == "Support" and any(
        re.fullmatch(r"(?:tipo|mossa)\s+scudo[.!;]?", strip_accents_lower(sent))
        for sent in sentences
    ):
        mech["isShield"] = True
        m_red = re.search(
            r"riduce\s+(?:i\s+danni\s+di\s+(\d+)|(?:di\s+)?(\d+)\s+dann[oi])",
            eff_low,
        )
        if m_red:
            mech["shieldReduction"] = int(m_red.group(1) or m_red.group(2))

    # Healing & Will Point cost
    if re.search(r"cura semplice", eff_low):
        mech["healHp"] = 3
    elif re.search(r"cura completa", eff_low):
        mech["healHp"] = 5
    elif re.search(r"cura minore", eff_low):
        m_ch = re.search(r"cura(?:\s+solo)?\s+(\d+)\s+ps", eff_low)
        mech["healHp"] = int(m_ch.group(1)) if m_ch else 1
    else:
        m_heal = re.search(r"recupera\s+(\d+)\s+ps|si cura di\s+(\d+)\s+ps", eff_low)
        if m_heal and target == "self" and not re.search(r"alla fine di ogni round|per ogni danno", eff_low):
            val = int(m_heal.group(1) or m_heal.group(2))
            if val >= 2:
                mech["healHp"] = val
        if "healHp" not in mech:
            for sent in sentences:
                sent_low = strip_accents_lower(sent)
                if re.search(r"per ogni danno|alla fine di ogni round", sent_low):
                    continue
                m_self_heal = re.search(
                    r"\bcura(?:\s+di)?\s+(\d+)\s+ps\s+(?:dell['’]|l['’])utilizzatore\b",
                    sent_low,
                )
                if m_self_heal:
                    val = int(m_self_heal.group(1))
                    if val >= 1:
                        mech["healHp"] = val
                        break

    if re.search(
        r"spend[ei]\s+1\s+punto\s+volonta|consuma\s+1\s+punto\s+volonta|costa\s+1\s+(?:punto\s+volonta|pv)",
        eff_low,
    ):
        mech["costsWillPoint"] = True

    # Chance effects ("Tira N Dadi/Dado Opportunità per ...")
    chance_effects: list[dict[str, Any]] = []
    unconditional_sentences: list[str] = []

    for sent in sentences:
        slow = strip_accents_lower(sent)
        chance_matches = list(re.finditer(
            r"(?:tira\s+)?(\d+)\s+dad[oi]\s+opportunita\b(?:\s+per|\s*:)?\s*([^.;]+)",
            slow,
        ))
        if chance_matches:
            for cm in chance_matches:
                dice = int(cm.group(1))
                clause = re.sub(r"^[,;:\-–—\s]+", "", cm.group(2)).strip()
                st = parse_status_from_text(clause)
                sc_list = parse_stat_change_phrase(clause)
                desc_clause = clause[:1].upper() + clause[1:] if clause else sent
                ce: dict[str, Any] = {
                    "dice": dice,
                    "descriptionIt": f"{dice} {'Dado' if dice == 1 else 'Dadi'} Opp.: {desc_clause}",
                }
                if st:
                    ce["status"] = st
                elif len(sc_list) == 1:
                    ce["statChange"] = sc_list[0]
                elif len(sc_list) > 1:
                    ce["statChanges"] = sc_list
                chance_effects.append(ce)
        else:
            unconditional_sentences.append(sent)

    if chance_effects:
        mech["chanceEffects"] = chance_effects

    # Guaranteed status & unconditional stat changes (only for primary target moves)
    stat_changes: list[dict[str, Any]] = []
    guaranteed_status: str | None = None

    for sent in unconditional_sentences:
        slow = strip_accents_lower(sent)
        has_conditional = bool(
            re.search(r"\b(?:non|se|ogni|quando|fino\s+a|massimo)\b", slow)
        )
        is_on_hit_acc_penalty = bool(
            re.search(
                r"^se\s+ha\s+successo,\s+rimuov(?:e|i|ono|ere)\s+\d+\s+success[oi]\s+(?:da|a)\s+tutti\s+i\s+tiri\s+(?:di\s+)?precisione\b",
                slow,
            )
        )
        if has_conditional and not is_on_hit_acc_penalty and not re.search(r"\bquando\s+inizia\s+a\s+caricarsi\b", slow):
            # Avoid misparsing conditional / explanatory clauses like "se il bersaglio..." unless it's guaranteed status
            if not re.search(r"^(?:paralizza|addormenta|confond[ei]|avvelena|intossica|infligg[ei])", slow):
                continue

        # Guaranteed status check
        if guaranteed_status is None:
            m_g = re.search(
                r"\b(infligg[ei]\s+(?:bruciatura(?:\s+di\s+\d+°?\s*grado)?|paralisi|avvelenamento(?:\s+grave)?|intossicazione|sonno|congelamento|confusione)|"
                r"paralizza(?:\s+il\s+bersaglio)?|addormenta(?:\s+il\s+bersaglio)?|confond[ei](?:\s+il\s+bersaglio)?|avvelena(?:\s+gravemente)?(?:\s+il\s+bersaglio)?|"
                r"diventa\s+infatuat\w*)\b",
                slow,
            )
            if m_g and not slow.startswith("*") and not re.search(r"non infligg[ei]|immune|cura|con\s+attributi\s+aumentati", slow):
                st = parse_status_from_text(m_g.group(0))
                if st and st != "flinch":
                    guaranteed_status = st

        # Unconditional stat changes
        if target in ("self", "single", "allFoes", "ally", "allies", "area", "battlefield"):
            # Skip type-conditional battlefield buffs (e.g. Aracampo, Fiordifesa),
            # entry-hazard triggers (e.g. Rete Vischiosa), and side-wide auras (e.g. Ventoincoda)
            if target in ("area", "battlefield") and re.search(
                r"\bdi\s+tipo\b|che\s+entrano\s+nel\s+campo|\blato\s+dell['’]?utilizzatore\b",
                slow,
            ):
                continue
            for sc in parse_stat_change_phrase(sent):
                # Avoid duplicates on same stat
                if not any(x["stat"] == sc["stat"] and x["target"] == sc["target"] for x in stat_changes):
                    stat_changes.append(sc)

    if guaranteed_status:
        mech["guaranteedStatus"] = guaranteed_status
    if stat_changes:
        mech["statChanges"] = stat_changes

    return mech


def extract_moves(doc: pymupdf.Document) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    moves: list[dict[str, Any]] = []
    used_ids: set[str] = set()
    norm_to_move: dict[str, dict[str, Any]] = {}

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

    def process_cell(cell_lines: list[tuple[float, float, float, str]], col_x0: float, y_min: float, page_type: str | None):
        nonlocal moves, norm_to_move
        ghost_exact = {
            "Name",
            "POWER",
            "Move Description",
            "Tipo:",
            "Precisione: D",
            "Effetto Aggiuntivo: None.",
            "Effetto Aggiuntivo: Neutrale.",
        }
        move_desc_ys = [l[1] for l in cell_lines if clean_text(l[3]) == "Move Description"]
        move_desc_y = min(move_desc_ys) if move_desc_ys else None
        has_ghost = any(clean_text(l[3]) in ghost_exact for l in cell_lines)
        has_real_dmg = any(
            clean_text(l[3]).lower().startswith("riserva di danno:")
            and clean_text(l[3]) != "Riserva di Danno: -"
            for l in cell_lines
        )
        filtered_cell: list[tuple[float, float, float, str]] = []
        seen_rd_dash = False
        for l in cell_lines:
            cl = clean_text(l[3])
            if cl in ghost_exact:
                continue
            if cl == "Riserva di Danno: -":
                if has_ghost and has_real_dmg:
                    continue
                if has_ghost and seen_rd_dash:
                    continue
                seen_rd_dash = True
            filtered_cell.append(l)
        cell_lines = filtered_cell

        full_text = "\n".join(l[3] for l in cell_lines)
        if "Tipo:" not in full_text or ("Categoria:" not in full_text and "CATEGORIA:" not in full_text):
            return

        # Name: largest font near top of cell (y < y_min + 45) or above flavor/Effetto
        # Note: p.545 places Scontro / Stabilizzare un Alleato title around y_min + 70, after Effetto Aggiuntivo!
        title_cands = [
            l for l in cell_lines
            if l[0] < col_x0 + 205
            and l[3] not in ("POTENZA", "POWER", "Name", "Move Description")
            and not l[3].startswith(("Tipo:", "Precisione:", "PRECISONE:", "TIRO AZIONE:", "Riserva di"))
            and not EFFETTO_LINE_RE.match(l[3])
            and not re.fullmatch(r"[-*\d]+", l[3])
            and l[2] >= 13.5
        ]
        if not title_cands:
            return
        # Sort by size desc, then y closeness to y_min
        title_cands.sort(key=lambda t: (-t[2], t[1]))
        name_it = clean_text(title_cands[0][3])
        if name_it == "Vasterngia":
            name_it = "Vastenergia"
        if name_it in ("Name", "POTENZA", "POWER"):
            return

        # Right-side icon box lines
        icon_lines = [
            (l[1], l[3])
            for l in cell_lines
            if l[0] >= col_x0 + 180
        ]

        # Left-side body lines (x < col_x0 + 180) ordered top to bottom
        body = sorted([l for l in cell_lines if l[0] < col_x0 + 180], key=lambda l: l[1])

        # Locate Effetto Aggiuntivo block vs Flavor block (bottom bar usually starts >= title_y + 72 or has smaller/different gap)
        # Reconstruct structured card text from body lines excluding title & header junk
        structured_lines: list[str] = []
        flavor_lines: list[str] = []
        title_y = title_cands[0][1]
        saw_effetto = False
        prev_y: float | None = None

        for lx, ly, lsz, ltxt in body:
            if ltxt == name_it and abs(ly - title_y) < 3.0:
                continue
            if ltxt in ("POTENZA", "POWER"):
                continue
            if EFFETTO_LINE_RE.match(ltxt):
                saw_effetto = True
            # After Effetto starts, a Move Description anchor, large vertical gap (> 16pt), or bottom band begins flavor
            if saw_effetto and prev_y is not None and (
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

        joined = clean_text(" ".join(structured_lines))
        # Handle p.545 layout where flavor sits at bottom below title
        flavor_it = clean_text(" ".join(flavor_lines))

        # Parse Tipo & Categoria
        m_tc = re.search(
            r"Tipo:\s*([A-Za-zÀ-ÿ]+)?\s*Categoria:\s*([A-Za-zÀ-ÿ/]+)",
            joined,
            re.IGNORECASE,
        )
        raw_type = (m_tc.group(1) or "") if m_tc else ""
        raw_cat = (m_tc.group(2) or "Supporto") if m_tc else "Supporto"

        move_type = TYPE_IT_TO_EN.get(strip_accents_lower(raw_type))
        if not move_type and page_type:
            move_type = page_type
        if not move_type:
            move_type = "Normal"

        category = parse_move_category(raw_cat)

        # Parse Precisione / TIRO AZIONE
        m_acc = re.search(
            r"(?:Precisione|PrecisONE|TIRO AZIONE)\s*:\s*(.*?)(?=\s*Riserva\s+d[iI]\s+Dann[oi]\s*:)",
            joined,
            re.IGNORECASE,
        )
        acc_attrs, acc_skills, acc_mode = parse_accuracy_field(m_acc.group(1) if m_acc else "")

        # Parse Riserva di Danno
        m_dmg = re.search(
            r"Riserva\s+d[iI]\s+Dann[oi]\s*:\s*(.*?)(?=\s*(?:ef+et+[oi]\s+ag+iuntiv[oi]|added\s+effect)\s*:?)",
            joined,
            re.IGNORECASE,
        )
        dmg_raw = m_dmg.group(1).strip() if m_dmg else "-"
        dmg_attrs = parse_damage_attributes(dmg_raw, category)

        # Parse Effetto Aggiuntivo (fail loudly rather than silently substituting a stub)
        effect_it = extract_effect_text(name_it, joined)
        effect_it, flavor_it = rebalance_effect_and_flavor(effect_it, flavor_it)

        # Parse Power from POTENZA box (right side above Tipo) OR Riserva di Danno + N
        power = 0
        pwr_cands = [
            ntxt for ny, ntxt in icon_lines
            if ny <= y_min + 45 and re.fullmatch(r"\d+\*?", ntxt.strip())
        ]
        p_from_dmg = extract_power_from_damage_pool(dmg_raw)
        if category == "Support":
            power = 0
        elif has_ghost and p_from_dmg is not None:
            power = p_from_dmg
        elif pwr_cands:
            power = int(re.sub(r"\D", "", pwr_cands[0]))
        elif p_from_dmg is not None:
            power = p_from_dmg

        mech = parse_move_mechanics(name_it, move_type, category, effect_it, icon_lines)

        key = norm_key(name_it)
        if key in MVP_MOVES:
            move_id, name_en = MVP_MOVES[key]
        else:
            base_slug = slugify(name_it)
            move_id = base_slug
            n = 2
            while move_id in used_ids:
                move_id = f"{base_slug}-{n}"
                n += 1
            name_en = name_it

        used_ids.add(move_id)
        entry: dict[str, Any] = {
            "id": move_id,
            "name": name_en,
            "nameIt": name_it,
            "type": move_type,
            "category": category,
            "power": power,
            "accuracyAttributes": acc_attrs,
            "accuracySkills": acc_skills,
        }
        if acc_mode:
            entry["accuracyMode"] = acc_mode
        if dmg_attrs:
            entry["damageAttributes"] = dmg_attrs
        entry.update(mech)
        entry["effectIt"] = effect_it
        if flavor_it and flavor_it != effect_it:
            entry["flavorIt"] = flavor_it

        moves.append(entry)
        norm_to_move[key] = entry
        norm_to_move[strip_accents_lower(name_it)] = entry
        norm_to_move[re.sub(r"[^a-z0-9]", "", strip_accents_lower(name_it))] = entry

    for pno in range(456, 546):
        page = doc[pno - 1]
        td = page.get_text("dict")

        # Determine page type header (top-right or intro box "Mosse <Tipo>")
        page_type: str | None = None
        all_lines: list[tuple[float, float, float, str]] = []
        for block in td["blocks"]:
            if block["type"] != 0:
                continue
            for line in block["lines"]:
                spans = [s for s in line["spans"] if s["text"].strip()]
                if not spans:
                    continue
                y0 = line["bbox"][1]
                if y0 < 75:
                    header_txt = join_spans(spans)
                    if header_txt:
                        for k, v in TYPE_IT_TO_EN.items():
                            if strip_accents_lower(header_txt) == k:
                                page_type = v
                # Split spans per column and left/right icon boundary (col_x0 + 180)
                # before join_spans so right-column icon tokens never splice into effectIt.
                buckets: list[list[dict[str, Any]]] = [[], [], [], []]
                for s in spans:
                    sx0 = s["bbox"][0]
                    if sx0 < col_bounds[0][1]:
                        if sx0 < col_bounds[0][0] + 180:
                            buckets[0].append(s)
                        else:
                            buckets[1].append(s)
                    else:
                        if sx0 < col_bounds[1][0] + 180:
                            buckets[2].append(s)
                        else:
                            buckets[3].append(s)
                for bucket in buckets:
                    if not bucket:
                        continue
                    txt = join_spans(bucket)
                    if not txt:
                        continue
                    bx0 = min(s["bbox"][0] for s in bucket)
                    max_sz = max(s["size"] for s in bucket)
                    all_lines.append((bx0, y0, max_sz, txt))

        if pno == 545:
            # p.545 has two special stacked entries at top left (Scontro, Stabilizzare un Alleato)
            left_special = [l for l in all_lines if l[0] < 305 and l[1] < 410]
            # Split between Scontro and Stabilizzare un Alleato
            split_y = 205.0
            for lx, ly, lsz, ltxt in left_special:
                if "Stabilizzare" in ltxt:
                    split_y = min(split_y, ly - 5)
            # Find POTENZA above Stabilizzare un Alleato
            potenzas = sorted(l[1] for l in left_special if l[3] == "POTENZA")
            if len(potenzas) >= 2:
                split_y = potenzas[1] - 6.0
            c1 = [l for l in left_special if 74 <= l[1] < split_y]
            c2 = [l for l in left_special if split_y <= l[1] < 410]
            if c1:
                process_cell(c1, 10.0, 74.0, page_type)
            if c2:
                process_cell(c2, 10.0, split_y, page_type)
            continue

        for cx0, cx1 in col_bounds:
            for ry0, ry1 in row_bands:
                cell = [
                    l for l in all_lines
                    if cx0 <= l[0] < cx1 and ry0 <= l[1] < ry1
                ]
                if cell:
                    process_cell(cell, cx0, ry0, page_type)

    moves.sort(key=lambda m: strip_accents_lower(m["nameIt"]))
    return moves, norm_to_move


# ---------------------------------------------------------------------------
# 3. POKÉDEX EXTRACTION (pp. 138 - 447)
# ---------------------------------------------------------------------------

def classify_rank_ball(drawings_in_box: list[dict[str, Any]]) -> str:
    """Classify Pokédex move rank icon from vector RGB fills."""
    colors: list[tuple[float, float, float]] = []
    for d in drawings_in_box:
        f = d.get("fill")
        if f and len(f) == 3:
            r, g, b = f
            # Ignore pure black/white/grey outlines & neutral dots
            if max(r, g, b) < 0.28 or min(r, g, b) > 0.85:
                continue
            if abs(r - g) < 0.08 and abs(g - b) < 0.08:
                continue
            colors.append((r, g, b))

    if not colors:
        return "starter"

    teal = sum(
        1
        for r, g, b in colors
        if g > 0.55 and b > 0.55 and r < 0.35 and (b - g) < 0.12
    )
    purple = sum(1 for r, g, b in colors if r > 0.45 and b > 0.45 and g < 0.45)
    orange = sum(1 for r, g, b in colors if r > 0.72 and 0.25 <= g <= 0.58 and b < 0.25)
    green = sum(1 for r, g, b in colors if g > 0.55 and r < 0.60 and b < 0.68)
    yellow = sum(1 for r, g, b in colors if r > 0.78 and g > 0.62 and b < 0.32)
    blue = sum(
        1
        for r, g, b in colors
        if b > 0.60 and r < 0.35 and g >= 0.38 and (g <= 0.55 or (b - g) >= 0.12)
    )
    red = sum(1 for r, g, b in colors if r > 0.70 and g < 0.32 and b < 0.32)

    if teal >= 1 and red == 0 and blue == 0:
        return "champion"
    if purple >= 1:
        return "master"
    if orange >= 1 or green >= 2:
        return "expert"
    if yellow >= 1:
        return "advanced"
    if blue >= 1 or (teal >= 1 and red >= 1):
        # Great Ball (Standard) uses blue/cyan-blue fills, typically with red stripes.
        return "standard"
    if red >= 3:
        return "ace"
    if red >= 1:
        return "rookie"
    if green >= 1:
        return "expert"
    return "starter"


def extract_stat_dots(drawings: list[dict[str, Any]], x_start: float, x_end: float, row_y: float) -> tuple[int, int]:
    """Count filled (min) and unfilled (max - min) vector dots in an attribute row."""
    seen: list[tuple[float, float, int]] = []  # (cx, cy, kind: 1=filled, 0=empty)
    for d in drawings:
        r = d["rect"]
        if not (x_start <= r.x0 <= x_end and abs((r.y0 + r.y1) / 2.0 - (row_y + 4.5)) <= 7.0):
            continue
        if not (4.2 <= r.width <= 9.5 and 4.2 <= r.height <= 9.5 and abs(r.width - r.height) <= 1.8):
            continue
        f = d.get("fill")
        if not f or len(f) != 3:
            continue
        avg = sum(f) / 3.0
        if avg < 0.55:
            kind = 1
        elif avg > 0.72:
            kind = 0
        else:
            continue
        cx, cy = (r.x0 + r.x1) / 2.0, (r.y0 + r.y1) / 2.0
        # Deduplicate overlapping stroke/fill passes at same center
        duplicate = False
        for sx, sy, sk in seen:
            if abs(sx - cx) < 2.2 and abs(sy - cy) < 2.2 and sk == kind:
                duplicate = True
                break
        if not duplicate:
            seen.append((cx, cy, kind))

    # Cluster by x coordinate (dots spaced ~6.5pt apart)
    if not seen:
        return 1, 3
    seen.sort(key=lambda t: t[0])
    clusters: list[int] = []
    last_x = -999.0
    for cx, _, kind in seen:
        if cx - last_x < 2.5:
            # Prefer filled if both exist in same slot
            clusters[-1] = max(clusters[-1], kind)
        else:
            clusters.append(kind)
            last_x = cx

    min_v = sum(clusters)
    max_v = len(clusters)
    min_v = max(1, min_v)
    max_v = max(min_v, max_v)
    return min_v, max_v


# Explicit National Dex lookup for headerless PDF cards (e.g. Ultra Beasts) and
# collided headers so extraction does not rely on `last_dex` fallback.
SPECIES_DEX_OVERRIDES: dict[str, int] = {
    "mega-sableye": 302,
    "beartic": 614,
    "uc-01-parasitus": 793,
    "uc-02-expansio": 794,
    "uc-02-elegantia": 795,
    "uc-03-lumen": 796,
    "uc-04-propulsus": 797,
    "uc-04-sectio": 798,
    "uc-05-voracitas": 799,
    "necrozma-ultra": 800,
    "uc-06-viscosus": 803,
    "uc-07-aculeus": 804,
    "ucstructura": 805,
    "ucfragor": 806,
}

# Normalize known PDF header typos while preserving canonical IDs for saved records.
SPECIES_DISPLAY_NAME_OVERRIDES: dict[str, str] = {
    "mega-dampa": "Mega-Drampa",
    "charmeleon-tipo": "Charmeleon",
    "kangaskhan-tipo": "Kangaskhan",
    "chandelure-tipo": "Chandelure",
}
SPECIES_CANONICAL_ID_OVERRIDES: dict[str, str] = {
    "mega-drampa": "mega-dampa",
    "charmeleon": "charmeleon-tipo",
    "kangaskhan": "kangaskhan-tipo",
    "chandelure": "chandelure-tipo",
}


# Explicit stage overrides for cards whose PDF evolution text omits or uses a
# non-standard label for a Final-stage species.
SPECIES_EVOLUTIVE_STAGE_OVERRIDES: dict[str, str] = {
    "metagross": "Final",
    "greninja-morfosintonia": "Final",
}

DEFAULT_HEIGHT_M = 0.7
DEFAULT_WEIGHT_KG = 10.0

# Explicit dimension overrides for cards whose PDF uses non-numeric placeholders (e.g. ???kg / ??? lbs).
SPECIES_DIMENSION_OVERRIDES: dict[str, dict[str, float]] = {
    "eternatus-poison-dragon-2": {"heightM": 100.0, "weightKg": 999.9},
}

POKEDEX_UNKNOWN_DIM_RE = re.compile(
    r"(?:^|\s)\?+\s*(?:kg|m)\s*(?:/\s*\?+\s*(?:lbs?|ft|in|['\"]))?(?=\s|$)|(?:^|\s)\?+\s*lbs?\b",
    re.IGNORECASE,
)

POKEDEX_DESC_BLEED_RE = re.compile(
    r"Stadio Evolutiv|Tempo di Evoluzione|Evolve con|Evolve tramite|Evolve per|Evolves by|\?\?\?kg|\?\?\?\s*lbs",
    re.IGNORECASE,
)
POKEDEX_NO_DATA_LOWERCASE_RE = re.compile(
    r"(Il Pokédex non contiene dati\.)\s+([a-zàèéìòù][^.]*\.(?:\s+|$))"
)
POKEDEX_TRUNCATED_EVO_RE = re.compile(
    r"(?:tenendo(?:\s+un)?|Solo se|Bacca ed|Evolve con:?)\s*\.?$",
    re.IGNORECASE,
)
POKEDEX_ENGLISH_EVO_RE = re.compile(
    r"\b(?:First|Second|Final)\b|Sun Stone|Leaf/Sun Stone|Thunder Stone|Evolve con a\b",
    re.IGNORECASE,
)


def split_pokedex_line_spans(
    spans: list[dict[str, Any]],
    stats_on_left: bool,
) -> list[tuple[float, float, float, float, float, str]]:
    """Bucket PyMuPDF line spans by Pokédex card column before joining text."""
    if stats_on_left:
        # title_x_range (10..158), stats_x_range (158..300), move_cols[0] (300..443), move_cols[1] (443..)
        cutoffs = (158.0, 300.0, 443.0)
    else:
        # move_cols[0] (..164), move_cols[1] (164..302), title_x_range (302..448), stats_x_range (448..)
        cutoffs = (164.0, 302.0, 448.0)

    buckets: list[list[dict[str, Any]]] = [[], [], [], []]
    for s in spans:
        sx0 = s["bbox"][0]
        if sx0 < cutoffs[0]:
            buckets[0].append(s)
        elif sx0 < cutoffs[1]:
            buckets[1].append(s)
        elif sx0 < cutoffs[2]:
            buckets[2].append(s)
        else:
            buckets[3].append(s)

    result: list[tuple[float, float, float, float, float, str]] = []
    for bucket in buckets:
        if not bucket:
            continue
        txt = join_spans(bucket)
        if not txt:
            continue
        bx0 = min(s["bbox"][0] for s in bucket)
        by0 = min(s["bbox"][1] for s in bucket)
        bx1 = max(s["bbox"][2] for s in bucket)
        by1 = max(s["bbox"][3] for s in bucket)
        max_sz = max(s["size"] for s in bucket)
        result.append((bx0, by0, bx1, by1, max_sz, txt))
    return result


def strip_leading_ability_bleed(
    desc_lines: list[str],
    ab_raw: str,
    ability_names: list[str] | None = None,
) -> list[str]:
    """Strip leaked single or joined ability names from the start of description lines."""
    if not desc_lines:
        return desc_lines

    candidates: list[str] = []
    ab_clean = clean_text(ab_raw)
    if ab_clean:
        candidates.append(ab_clean)
        for chunk in re.split(r"[,/|]", ab_clean):
            chunk_c = clean_text(chunk)
            if chunk_c:
                candidates.append(chunk_c)
                for sub in re.split(r"\s+(?:e|ed|o|or|and)\s+", chunk_c, flags=re.IGNORECASE):
                    sub_c = clean_text(sub)
                    if sub_c:
                        candidates.append(sub_c)

    resolved_names = [clean_text(n) for n in (ability_names or []) if clean_text(n)]
    candidates.extend(resolved_names)
    if len(resolved_names) >= 2:
        for i, first_name in enumerate(resolved_names):
            for j, second_name in enumerate(resolved_names):
                if i == j:
                    continue
                for sep in (" e ", " ed ", " o ", ", ", " / ", "/"):
                    candidates.append(f"{first_name}{sep}{second_name}")

    # Deduplicate and match longest candidates first so joined pairs strip before single names
    unique_candidates = sorted(
        {c for c in candidates if len(c) >= 3},
        key=len,
        reverse=True,
    )
    if not unique_candidates:
        return desc_lines

    cleaned = list(desc_lines)
    while cleaned:
        first = clean_text(cleaned[0])
        matched = False
        for cand in unique_candidates:
            pattern = re.compile(
                rf"^{re.escape(cand)}(?:\s+(?:e|ed|o|or|and)\s+|\s*[,/|]\s*|\s+|$)",
                re.IGNORECASE,
            )
            m = pattern.match(first)
            if m:
                remainder = first[m.end():].strip()
                if remainder:
                    cleaned[0] = remainder
                else:
                    cleaned = cleaned[1:]
                matched = True
                break
        if not matched:
            break
    return cleaned


def _parse_localized_number(raw: str) -> float:
    """Parse numeric strings with optional decimal/thousands separators and trailing '+'."""
    s = raw.strip().rstrip("+").replace(" ", "")
    if "." in s and "," in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        if re.fullmatch(r"[1-9]\d{0,2}(?:,\d{3})+", s):
            s = s.replace(",", "")
        else:
            s = s.replace(",", ".")
    elif "." in s:
        if re.fullmatch(r"[1-9]\d{0,2}(?:\.\d{3})+", s):
            s = s.replace(".", "")
    return float(s)


def parse_pokedex_dimensions(info_text: str) -> tuple[float, float, bool, bool]:
    """Parse height (m) and weight (kg) from Pokédex info text, reporting fallback usage."""
    height_m = DEFAULT_HEIGHT_M
    height_fallback = True
    m_h = re.search(r"(\d+(?:[.,]\d+)*)\s*\+?\s*m\b", info_text, re.IGNORECASE)
    if m_h:
        height_m = _parse_localized_number(m_h.group(1))
        height_fallback = False
    else:
        m_cm = re.search(r"(\d+(?:[.,]\d+)*)\s*\+?\s*cm\b", info_text, re.IGNORECASE)
        if m_cm:
            height_m = round(_parse_localized_number(m_cm.group(1)) / 100.0, 2)
            height_fallback = False
        else:
            m_ft_in = re.search(r"(\d+)\s*'\s*(\d+(?:[.,]\d+)?)?\s*\"?", info_text)
            m_ft = re.search(r"(\d+(?:[.,]\d+)*)\s*\+?\s*ft\b", info_text, re.IGNORECASE)
            if m_ft_in:
                feet = float(m_ft_in.group(1))
                inches = _parse_localized_number(m_ft_in.group(2)) if m_ft_in.group(2) else 0.0
                height_m = round((feet + inches / 12.0) * 0.3048, 2)
                height_fallback = False
            elif m_ft:
                height_m = round(_parse_localized_number(m_ft.group(1)) * 0.3048, 2)
                height_fallback = False

    weight_kg = DEFAULT_WEIGHT_KG
    weight_fallback = True
    m_w_kg = re.search(r"(\d+(?:[.,]\d+)*)\s*\+?\s*kg\b", info_text, re.IGNORECASE)
    if m_w_kg:
        weight_kg = _parse_localized_number(m_w_kg.group(1))
        weight_fallback = False
    else:
        m_w_ton = re.search(
            r"(\d+(?:[.,]\d+)*)\s*\+?\s*(?:tonnellat[ae]|tons?|mt|t)\b",
            info_text,
            re.IGNORECASE,
        )
        if m_w_ton:
            weight_kg = round(_parse_localized_number(m_w_ton.group(1)) * 1000.0, 1)
            weight_fallback = False
        else:
            m_w_lbs = re.search(r"(\d+(?:[.,]\d+)*)\s*\+?\s*lbs?\b", info_text, re.IGNORECASE)
            if m_w_lbs:
                weight_kg = round(_parse_localized_number(m_w_lbs.group(1)) * 0.45359237, 1)
                weight_fallback = False

    return height_m, weight_kg, height_fallback, weight_fallback


def clean_pokedex_description(
    info_lines: list[tuple[float, float, float, float, float, str]],
    ab_raw: str,
    ability_names: list[str] | None = None,
) -> str:
    """Filter height/weight/unknown-weight lines, strip placeholder tokens and ability bleed, and drop orphaned fragments."""
    desc_lines: list[str] = []
    for l in info_lines:
        raw_line = clean_text(POKEDEX_UNKNOWN_DIM_RE.sub(" ", l[5]))
        if not raw_line:
            continue
        if re.match(r"^(ALTEZZA|PESO|HEIGHT|WEIGHT)\b", raw_line, re.IGNORECASE):
            continue
        if re.search(
            r"(?:\d+(?:[.,]\d+)*\s*\+?|\?+)\s*(?:m\s*/|kg\s*/|lbs?|tons?|tonnellat[ae])",
            raw_line,
            re.IGNORECASE,
        ):
            continue
        if len(raw_line) > 14:
            desc_lines.append(raw_line)
    # Skip short category subtitle like "Pokémon Seme" if multiple lines
    if len(desc_lines) > 1 and desc_lines[0].startswith("Pokémon "):
        desc_lines = desc_lines[1:]
    desc_lines = strip_leading_ability_bleed(desc_lines, ab_raw, ability_names)
    text = clean_text(" ".join(desc_lines))
    text = POKEDEX_NO_DATA_LOWERCASE_RE.sub(r"\1 ", text).strip()
    return clean_text(text)


def collect_evolution_lines(
    band_lines: list[tuple[float, float, float, float, float, str]],
    stats_x_range: tuple[float, float],
    by1: float,
    abil_y0: float,
) -> tuple[list[tuple[float, float, float, float, float, str]], float]:
    """Collect evolution header and wrapped continuation lines inside stats_x_range."""
    evo_header_prefixes = (
        "stadio evolutiv",
        "tempo di evoluzione",
        "evolve con",
        "evolve tramite",
        "evolve per",
        "evolves by",
        "evolves with",
    )
    evo_headers = [
        l for l in band_lines
        if stats_x_range[0] <= l[0] < stats_x_range[1]
        and l[5].lower().startswith(evo_header_prefixes)
    ]
    if not evo_headers:
        return [], abil_y0 + 28.0

    y_evo_start = min(l[1] for l in evo_headers)
    # Stop before mini-evolution labels (#NNN) at the bottom of the stats column
    footer_ys = [
        l[1] for l in band_lines
        if stats_x_range[0] <= l[0] < stats_x_range[1]
        and l[1] > y_evo_start + 4.0
        and re.search(r"#\d+", l[5])
    ]
    y_evo_end = min(footer_ys) if footer_ys else by1

    st_evo_lines = sorted(
        [
            l for l in band_lines
            if stats_x_range[0] <= l[0] < stats_x_range[1]
            and (y_evo_start - 0.5) <= l[1] < (y_evo_end - 0.5)
            and not re.match(
                r"^(?:Abilità|Abilities|PS|HP|Base|Rango\s*Suggerito.*|#\d+)\b",
                l[5],
                re.IGNORECASE,
            )
        ],
        key=lambda l: (l[1], l[0]),
    )
    return st_evo_lines, y_evo_start


def normalize_evolution_info_it(evo_raw: str) -> str:
    """Normalize residual English evolution tokens and spacing to Italian Corebook v3.0 wording."""
    text = clean_text(evo_raw)
    if not text:
        return ""
    text = re.sub(r"\bEvolve con:\s*", "Evolve con: ", text)
    text = re.sub(r"\s*Evolve con a Thunder Stone\.?", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\bLeaf/Sun Stone\b", "Pietrafoglia/Pietrasolare", text, flags=re.IGNORECASE)
    text = re.sub(r"\bSun Stone\b", "Pietrasolare", text, flags=re.IGNORECASE)
    text = re.sub(r"\bThunder Stone\b", "Pietratuono", text, flags=re.IGNORECASE)
    text = re.sub(r"(Stadio Evolutivo:\s*)First\.?(?=\s|$)", r"\1Base.", text, flags=re.IGNORECASE)
    text = re.sub(r"(Stadio Evolutivo:\s*)Second\.?(?=\s|$)", r"\1Intermedio.", text, flags=re.IGNORECASE)
    text = re.sub(r"(Stadio Evolutivo:\s*)Final\.?(?=\s|$)", r"\1Finale.", text, flags=re.IGNORECASE)
    text = re.sub(r"\.\.+", ".", text)
    return clean_text(text)


def classify_evolutive_stage(species_slug: str, evo_raw: str) -> str:
    """Classify species evolutiveStage from species slug and evolution text."""
    if species_slug in SPECIES_EVOLUTIVE_STAGE_OVERRIDES:
        return SPECIES_EVOLUTIVE_STAGE_OVERRIDES[species_slug]
    evo_low = strip_accents_lower(evo_raw)
    if species_slug.startswith("mega-"):
        return "Final"
    if "stadio evolutivo: sconosciut" in evo_low:
        return "Unknown"
    if "intermedi" in evo_low or "second" in evo_low:
        return "Second"
    if any(
        w in evo_low
        for w in ("final", "megaevol", "gigamax", "leggend", "mitic", "unica", "battle bond", "morfosintonia")
    ):
        return "Final"
    return "First"


def extract_pokedex(
    doc: pymupdf.Document,
    norm_to_ability: dict[str, dict[str, Any]],
    norm_to_move: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    cards: list[dict[str, Any]] = []
    band_bounds = [(16.0, 252.0), (252.0, 489.0), (489.0, 727.0), (727.0, 975.0)]
    last_dex = 0
    unmatched_abilities: Counter[str] = Counter()
    unmatched_moves: Counter[str] = Counter()

    def resolve_ability(raw_name: str) -> str | None:
        nk = norm_key(raw_name)
        sk = strip_accents_lower(raw_name)
        ak = re.sub(r"[^a-z0-9]", "", sk)
        for cand in (nk, sk, ak, ABILITY_NAME_ALIASES.get(nk, ""), ABILITY_NAME_ALIASES.get(sk, "")):
            if cand and cand in norm_to_ability:
                return norm_to_ability[cand]["id"]
        return None

    def resolve_move(raw_name: str) -> str | None:
        nk = norm_key(raw_name)
        sk = strip_accents_lower(raw_name)
        ak = re.sub(r"[^a-z0-9]", "", sk)
        for cand in (
            nk,
            sk,
            ak,
            MOVE_NAME_ALIASES.get(nk, ""),
            MOVE_NAME_ALIASES.get(sk, ""),
        ):
            if cand and cand in norm_to_move:
                return norm_to_move[cand]["id"]
        return None

    ability_id_to_name_it: dict[str, str] = {}
    for entry in norm_to_ability.values():
        aid = entry.get("id")
        name_it = entry.get("nameIt")
        if aid and name_it and aid not in ability_id_to_name_it:
            ability_id_to_name_it[aid] = name_it

    for pno in range(138, 448):
        page = doc[pno - 1]
        td = page.get_text("dict")
        drawings = page.get_drawings()

        # Collect raw PyMuPDF line spans with vertical midpoint before column bucketing
        page_raw_lines: list[tuple[float, list[dict[str, Any]]]] = []
        for b in td["blocks"]:
            if b["type"] != 0:
                continue
            for l in b["lines"]:
                spans = [s for s in l["spans"] if s["text"].strip()]
                if not spans:
                    continue
                ly0, ly1 = l["bbox"][1], l["bbox"][3]
                page_raw_lines.append(((ly0 + ly1) / 2.0, spans))

        for by0, by1 in band_bounds:
            band_raw_lines = [spans for y_mid, spans in page_raw_lines if by0 <= y_mid < by1]
            abil_spans = [
                s for spans in band_raw_lines for s in spans
                if "Abilità" in s["text"] or "Abilities" in s["text"]
            ]
            if not abil_spans:
                continue

            abil_x0, abil_y0 = abil_spans[0]["bbox"][0], abil_spans[0]["bbox"][1]
            stats_on_left = abil_x0 < 300.0

            band_lines: list[tuple[float, float, float, float, float, str]] = []
            for spans in band_raw_lines:
                band_lines.extend(split_pokedex_line_spans(spans, stats_on_left))

            if stats_on_left:
                title_x_range = (10.0, 158.0)
                stats_x_range = (158.0, 300.0)
                dot_x_range = (212.0, 300.0)
                move_cols = [
                    {"rango_x": (296.0, 326.0), "text_x": (325.0, 443.0)},
                    {"rango_x": (440.0, 472.0), "text_x": (471.0, 598.0)},
                ]
            else:
                title_x_range = (302.0, 448.0)
                stats_x_range = (448.0, 598.0)
                dot_x_range = (500.0, 595.0)
                move_cols = [
                    {"rango_x": (14.0, 46.0), "text_x": (45.0, 164.0)},
                    {"rango_x": (160.0, 192.0), "text_x": (191.0, 306.0)},
                ]

            # 1. Name & Dex Number
            header_cands = [
                l for l in band_lines
                if title_x_range[0] <= l[0] < title_x_range[1]
                and by0 <= l[1] <= by0 + 50.0
                and l[4] >= 13.0
                and not l[5].startswith("Pokédex")
                and not l[5].startswith("Tipo:")
            ]
            if not header_cands:
                # Fallback widen y slightly
                header_cands = [
                    l for l in band_lines
                    if title_x_range[0] <= l[0] < title_x_range[1]
                    and l[4] >= 14.0
                    and not l[5].startswith("Pokédex")
                    and not l[5].startswith("Tipo:")
                ]
            if not header_cands:
                continue
            header_cands.sort(key=lambda l: (-l[4], l[1]))
            top_cand = header_cands[0]
            same_row = sorted(
                [l for l in header_cands if abs(l[1] - top_cand[1]) <= 6.0],
                key=lambda l: l[0],
            )
            raw_title = re.sub(
                r"\s*Tipo:\s*$",
                "",
                clean_text(" ".join(l[5] for l in same_row)),
            ).strip()
            m_dex = re.match(r"^#(\d+)\s+(.+)$", raw_title)
            if m_dex:
                name = clean_text(m_dex.group(2))
                name_slug = slugify(name)
                name = SPECIES_DISPLAY_NAME_OVERRIDES.get(name_slug, name)
                dex_num = SPECIES_DEX_OVERRIDES.get(name_slug, int(m_dex.group(1)))
                last_dex = dex_num
            else:
                name = clean_text(raw_title)
                name_slug = slugify(name)
                name = SPECIES_DISPLAY_NAME_OVERRIDES.get(name_slug, name)
                if name_slug in SPECIES_DEX_OVERRIDES:
                    dex_num = SPECIES_DEX_OVERRIDES[name_slug]
                else:
                    # Try reading #NNN from mini-evolution labels at bottom of stats block
                    mini_nums = [
                        int(m.group(1))
                        for l in band_lines
                        if stats_x_range[0] <= l[0] <= stats_x_range[1] and l[1] > by1 - 35
                        for m in [re.search(r"#(\d+)", l[5])] if m
                    ]
                    dex_num = mini_nums[-1] if mini_nums else last_dex
                last_dex = dex_num

            # 2. Types
            type_lines = sorted(
                [
                    l for l in band_lines
                    if stats_x_range[0] <= l[0] < stats_x_range[1]
                    and by0 <= l[1] <= by0 + 42.0
                ],
                key=lambda l: l[0],
            )
            types: list[str] = []
            for tl in type_lines:
                txt = re.sub(r"Tipo:\s*", "", tl[5], flags=re.IGNORECASE).strip()
                for tok in txt.split():
                    t_en = TYPE_IT_TO_EN.get(strip_accents_lower(tok))
                    if t_en and t_en not in types:
                        types.append(t_en)
            if not types:
                types = ["Normal"]

            # 3. Attribute dots (Dexterity anchor -> all 5 rows spaced by ~18.0pt)
            dex_anchors = [
                l for l in band_lines
                if stats_x_range[0] <= l[0] < stats_x_range[1]
                and strip_accents_lower(l[5]) in ("destrezza", "dexterity")
            ]
            y_dex = dex_anchors[0][1] if dex_anchors else (by0 + 62.0)
            row_ys = {
                "strength": y_dex - 18.0,
                "dexterity": y_dex,
                "vitality": y_dex + 18.0,
                "special": y_dex + 36.0,
                "insight": y_dex + 54.0,
            }
            band_drawings = [
                d for d in drawings
                if by0 - 5 <= d["rect"].y0 <= by1 + 5
            ]
            attrs: dict[str, dict[str, int]] = {}
            for ak, ay in row_ys.items():
                mn, mx = extract_stat_dots(band_drawings, dot_x_range[0], dot_x_range[1], ay)
                attrs[ak] = {"min": mn, "max": mx}

            # 4. Base HP (large numeral sz >= 17 in PS: Base area)
            hp_cands = [
                l for l in band_lines
                if (stats_x_range[0] + 25) <= l[0] <= (stats_x_range[0] + 65)
                and (y_dex + 62.0) <= l[1] <= (y_dex + 92.0)
                and l[4] >= 17.0
                and re.fullmatch(r"\d+", l[5].strip())
            ]
            base_hp = int(hp_cands[0][5]) if hp_cands else 3

            # 5. Suggested Rank
            rank_lines = [
                l for l in band_lines
                if (stats_x_range[0] + 62) <= l[0] < stats_x_range[1]
                and (y_dex + 60.0) <= l[1] <= (y_dex + 100.0)
                and "rango" not in l[5].lower()
            ]
            suggested_rank = "standard"
            for rl in rank_lines:
                for tok in rl[5].split():
                    rk = RANK_IT_TO_ID.get(strip_accents_lower(tok))
                    if rk:
                        suggested_rank = rk
                        break

            # 6. Abilities
            st_evo_lines, y_evo_start = collect_evolution_lines(
                band_lines, stats_x_range, by1, abil_y0
            )
            ab_text_lines = sorted(
                [
                    l for l in band_lines
                    if stats_x_range[0] <= l[0] < stats_x_range[1]
                    and (abil_y0 - 0.5) <= l[1] < (y_evo_start - 1.5)
                    and l[4] < 16.5
                    and not re.match(
                        r"^(?:PS|HP|Base|Rango\s*Suggerito.*|Iniziale|Principiante|Standard|Avanzato|Esperto|Asso|Maestro|Campione|\d+)\s*:?$",
                        l[5],
                        re.IGNORECASE,
                    )
                ],
                key=lambda l: (l[1], l[0]),
            )
            ab_raw = " ".join(l[5] for l in ab_text_lines)
            ab_raw = re.sub(r"(?:Abilità|Abilities)\s*:\s*", "", ab_raw, flags=re.IGNORECASE).strip()

            # Split abilities by comma, "/", " e ", " o " cleanly while respecting multi-word names like "Pelle Scura e Magidifesa"
            # First split by "," and "/", then try matching " e " / " o " greedily against known ability dict!
            ability_ids: list[str] = []
            for chunk in re.split(r"[,/|]", ab_raw):
                chunk = clean_text(chunk)
                if not chunk:
                    continue
                direct = resolve_ability(chunk)
                if direct:
                    if direct not in ability_ids:
                        ability_ids.append(direct)
                    continue
                # Try splitting on " e " or " o " or " ed "
                sub_parts = re.split(r"\s+(?:e|ed|o|or|and)\s+", chunk, flags=re.IGNORECASE)
                if len(sub_parts) > 1:
                    all_ok = True
                    temp_ids: list[str] = []
                    for sp in sub_parts:
                        aid = resolve_ability(sp)
                        if aid:
                            temp_ids.append(aid)
                        else:
                            all_ok = False
                            unmatched_abilities[f"{sp} (in {name})"] += 1
                    for aid in temp_ids:
                        if aid not in ability_ids:
                            ability_ids.append(aid)
                else:
                    unmatched_abilities[f"{chunk} (in {name})"] += 1

            if not ability_ids:
                # Never leave empty if PDF had any known fallback
                ability_ids = ["run-away"]

            # 7. Evolution info & Stage
            evo_raw = normalize_evolution_info_it(" ".join(
                l[5] for l in sorted(st_evo_lines, key=lambda x: (x[1], x[0]))
            ))
            species_slug = slugify(name)
            evo_stage = classify_evolutive_stage(species_slug, evo_raw)
            if evo_raw:
                evolution_info_it = evo_raw
            elif evo_stage == "Final":
                evolution_info_it = "Stadio Evolutivo: Finale."
            else:
                evolution_info_it = "Stadio Base."

            # 8. Height, Weight & Description from left/title column
            info_lines = sorted(
                [
                    l for l in band_lines
                    if title_x_range[0] <= l[0] < title_x_range[1]
                    and l[1] > header_cands[0][1] + 15.0
                ],
                key=lambda l: (l[1], l[0]),
            )
            info_text = clean_text(" ".join(l[5] for l in info_lines))
            height_m, weight_kg, height_fallback, weight_fallback = parse_pokedex_dimensions(info_text)

            resolved_ability_names = [
                ability_id_to_name_it[aid]
                for aid in ability_ids
                if aid in ability_id_to_name_it
            ]
            description_it = (
                clean_pokedex_description(info_lines, ab_raw, resolved_ability_names)
                or f"Voce Pokédex di {name}."
            )

            # 9. Learnset (2 columns, rank balls + move names)
            learnset: list[dict[str, str]] = []
            seen_move_ids: set[str] = set()

            for col in move_cols:
                rx0, rx1 = col["rango_x"]
                tx0, tx1 = col["text_x"]
                hdr_lines = [
                    l for l in band_lines
                    if rx0 <= l[0] <= tx1 and by0 <= l[1] <= by0 + 36.0
                    and ("Mossa" in l[5] or "Rango" in l[5] or "RANGO" in l[5])
                ]
                tbl_top = (max(l[3] for l in hdr_lines) - 1.0) if hdr_lines else (by0 + 28.0)

                col_move_lines = sorted(
                    [
                        l for l in band_lines
                        if tx0 <= l[0] < tx1
                        and tbl_top <= l[1] < by1 - 2.0
                        and l[5] not in ("Tipo", "TIPO", "Mossa", "MOSSA", "Nome della")
                    ],
                    key=lambda l: (l[1], l[0]),
                )
                # Group lines on same y row (~4pt tolerance) -> left part may be Type, right part is Move Name
                rows: list[list[tuple[float, float, float, float, float, str]]] = []
                for l in col_move_lines:
                    if not rows or abs(l[1] - rows[-1][0][1]) > 5.5:
                        rows.append([l])
                    else:
                        rows[-1].append(l)

                for row in rows:
                    row.sort(key=lambda l: l[0])
                    row_y = row[0][1]
                    row_y_mid = (row[0][1] + row[0][3]) / 2.0
                    row_text = clean_text(" ".join(l[5] for l in row))
                    if not row_text or row_text.startswith("Nome della"):
                        continue

                    # Strip leading type token if PyMuPDF merged Type + Move Name on same line
                    tokens = row_text.split()
                    if len(tokens) == 1 and strip_accents_lower(tokens[0]) in TYPE_IT_TO_EN:
                        continue
                    if len(tokens) >= 2 and strip_accents_lower(tokens[0]) in TYPE_IT_TO_EN:
                        move_name_raw = " ".join(tokens[1:])
                    else:
                        move_name_raw = row_text

                    move_name_raw = re.sub(r"\s+y$", "", move_name_raw).strip()

                    mid = resolve_move(move_name_raw)
                    if not mid:
                        unmatched_moves[move_name_raw] += 1
                        continue

                    # Inspect vector drawings in rank ball box at (rx0..rx1, row_y_mid ± 7)
                    ball_drawings = [
                        d for d in band_drawings
                        if (rx0 - 3.0) <= d["rect"].x0 <= (rx1 + 3.0)
                        and abs((d["rect"].y0 + d["rect"].y1) / 2.0 - row_y_mid) <= 7.0
                        and d["rect"].width <= 16.0 and d["rect"].height <= 16.0
                    ]
                    rank_id = classify_rank_ball(ball_drawings)
                    if mid not in seen_move_ids:
                        seen_move_ids.add(mid)
                        learnset.append({"rank": rank_id, "moveId": mid})

            cards.append({
                "id": "",  # populated below after disambiguating forms
                "dexNumber": dex_num,
                "name": name,
                "types": types[:2],
                "baseHp": base_hp,
                "suggestedRank": suggested_rank,
                "evolutiveStage": evo_stage,
                "evolutionInfoIt": evolution_info_it,
                "heightM": height_m,
                "weightKg": weight_kg,
                "attributes": attrs,
                "abilities": ability_ids,
                "descriptionIt": description_it,
                "learnset": learnset,
                "_pno": pno,
                "_height_fallback": height_fallback,
                "_weight_fallback": weight_fallback,
            })

    # Disambiguate any cards sharing the exact same name (e.g. Ogerpon masks, Rotom/Deoxys forms)
    name_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for c in cards:
        name_groups[c["name"]].append(c)

    used_ids: set[str] = set()
    for base_name, group in name_groups.items():
        if len(group) == 1:
            c = group[0]
            raw_sid = slugify(c["name"])
            sid = SPECIES_CANONICAL_ID_OVERRIDES.get(raw_sid, raw_sid)
            if sid in used_ids:
                sid = f"{sid}-{c['dexNumber']}"
            c["id"] = sid
            used_ids.add(sid)
        else:
            for idx, c in enumerate(group):
                # Try type suffix or evo stage or index to distinguish cleanly
                t_suffix = "/".join(t for t in c["types"])
                label_suffix = None
                desc_low = strip_accents_lower(c["descriptionIt"] + " " + c["evolutionInfoIt"])
                for kw, lbl in [
                    ("maschera focolare", "Maschera Focolare"),
                    ("maschera pozzo", "Maschera Pozzo"),
                    ("maschera fondamenta", "Maschera Fondamenta"),
                    ("maschera turchese", "Maschera Turchese"),
                    ("forma attacco", "Forma Attacco"),
                    ("forma difesa", "Forma Difesa"),
                    ("forma velocità", "Forma Velocità"),
                    ("forma origine", "Forma Origine"),
                    ("forma cielo", "Forma Cielo"),
                    ("forma totem", "Forma Totem"),
                ]:
                    if kw in desc_low:
                        label_suffix = lbl
                        break
                if not label_suffix:
                    if idx == 0 and len(c["types"]) == 1:
                        label_suffix = None
                    else:
                        label_suffix = t_suffix
                if label_suffix:
                    candidate_name = f"{base_name} ({label_suffix})"
                elif idx > 0:
                    candidate_name = f"{base_name} (Forma {idx + 1})"
                else:
                    candidate_name = base_name
                # Guarantee uniqueness even among same-type forms
                final_name = candidate_name
                n = 2
                while any(x["name"] == final_name for x in group if x is not c and x.get("id")):
                    final_name = f"{candidate_name} {n}"
                    n += 1
                c["name"] = final_name
                sid = slugify(final_name)
                n = 2
                while sid in used_ids:
                    sid = f"{slugify(final_name)}-{n}"
                    n += 1
                c["id"] = sid
                used_ids.add(sid)

    dimension_fallbacks: list[dict[str, Any]] = []
    for c in cards:
        c.pop("_pno", None)
        height_fb = bool(c.pop("_height_fallback", False))
        weight_fb = bool(c.pop("_weight_fallback", False))
        dim_override = SPECIES_DIMENSION_OVERRIDES.get(c["id"])
        if dim_override:
            if "heightM" in dim_override:
                c["heightM"] = dim_override["heightM"]
                height_fb = False
            if "weightKg" in dim_override:
                c["weightKg"] = dim_override["weightKg"]
                weight_fb = False
        if height_fb or weight_fb:
            missing: list[str] = []
            if height_fb:
                missing.append(f"heightM={DEFAULT_HEIGHT_M}")
            if weight_fb:
                missing.append(f"weightKg={DEFAULT_WEIGHT_KG}")
            dimension_fallbacks.append({
                "id": c["id"],
                "name": c["name"],
                "fallbacks": missing,
            })

    stats = {
        "cards_extracted": len(cards),
        "unmatched_abilities": unmatched_abilities,
        "unmatched_moves": unmatched_moves,
        "dimension_fallbacks": dimension_fallbacks,
    }
    return cards, stats


# ---------------------------------------------------------------------------
# 4. VALIDATION & CLI ENTRYPOINT
# ---------------------------------------------------------------------------

def validate_datasets(
    abilities: list[dict[str, Any]],
    moves: list[dict[str, Any]],
    pokedex: list[dict[str, Any]],
) -> list[str]:
    errors: list[str] = []

    ab_ids = [a["id"] for a in abilities]
    mv_ids = [m["id"] for m in moves]
    pk_ids = [p["id"] for p in pokedex]

    if len(ab_ids) != len(set(ab_ids)):
        errors.append("Duplicate ability IDs detected")
    if len(mv_ids) != len(set(mv_ids)):
        errors.append("Duplicate move IDs detected")
    if len(pk_ids) != len(set(pk_ids)):
        errors.append("Duplicate Pokédex IDs detected")

    ab_set = set(ab_ids)
    ab_name_by_id = {a["id"]: a.get("nameIt", "") for a in abilities}
    mv_set = set(mv_ids)
    valid_types = set(TYPE_IT_TO_EN.values())
    valid_ranks = {"starter", "rookie", "standard", "advanced", "expert", "ace", "master", "champion"}

    for m_id, _ in MVP_MOVES.values():
        if m_id not in mv_set:
            errors.append(f"Missing MVP move ID: {m_id}")
    for a_id, _ in MVP_ABILITIES.values():
        if a_id not in ab_set:
            errors.append(f"Missing MVP ability ID: {a_id}")

    errors.extend(validate_abilities(abilities))

    for m in moves:
        if m["type"] not in valid_types:
            errors.append(f"Move {m['id']} invalid type {m['type']}")
        if m["category"] not in ("Physical", "Special", "Support"):
            errors.append(f"Move {m['id']} invalid category {m['category']}")
        if not m["accuracyAttributes"] or not m["accuracySkills"]:
            errors.append(f"Move {m['id']} missing accuracy attrs/skills")

    standard_learnset_count = 0
    for sp in pokedex:
        if not sp["types"] or not all(t in valid_types for t in sp["types"]):
            errors.append(f"Species {sp['id']} invalid types {sp['types']}")
        if sp["suggestedRank"] not in valid_ranks:
            errors.append(f"Species {sp['id']} invalid rank {sp['suggestedRank']}")
        if sp["baseHp"] < 1:
            errors.append(f"Species {sp['id']} invalid baseHp {sp['baseHp']}")
        for ak, vals in sp["attributes"].items():
            if vals["min"] < 1 or vals["min"] > vals["max"] or vals["max"] > 12:
                errors.append(f"Species {sp['id']} invalid attr {ak}: {vals}")
        for ab in sp["abilities"]:
            if ab not in ab_set:
                errors.append(f"Species {sp['id']} references unknown ability {ab}")
        desc = sp.get("descriptionIt", "")
        if POKEDEX_DESC_BLEED_RE.search(desc):
            errors.append(f"Species {sp['id']} descriptionIt contains PDF column/layout bleed: {desc[:80]!r}")
        if POKEDEX_NO_DATA_LOWERCASE_RE.search(desc):
            errors.append(f"Species {sp['id']} descriptionIt has lowercase fragment after no-data prefix")
        for ab in sp["abilities"]:
            ab_name = ab_name_by_id.get(ab, "")
            if ab_name and re.match(rf"^{re.escape(ab_name)}(?:\s+|$)", desc, re.IGNORECASE):
                errors.append(f"Species {sp['id']} descriptionIt starts with ability prefix {ab_name!r}")
        evo_info = sp.get("evolutionInfoIt", "")
        if POKEDEX_TRUNCATED_EVO_RE.search(evo_info):
            errors.append(f"Species {sp['id']} evolutionInfoIt appears truncated: {evo_info!r}")
        if POKEDEX_ENGLISH_EVO_RE.search(evo_info):
            errors.append(f"Species {sp['id']} evolutionInfoIt contains English token: {evo_info!r}")
        for lr in sp["learnset"]:
            if lr["rank"] not in valid_ranks:
                errors.append(f"Species {sp['id']} invalid learnset rank {lr['rank']}")
            if lr["moveId"] not in mv_set:
                errors.append(f"Species {sp['id']} references unknown move {lr['moveId']}")
            if lr["rank"] == "standard":
                standard_learnset_count += 1
            elif lr["rank"] == "champion" and sp["suggestedRank"] != "champion":
                errors.append(
                    f"Non-Champion species {sp['id']} (suggestedRank={sp['suggestedRank']}) "
                    f"has champion learnset move {lr['moveId']}"
                )

    if standard_learnset_count == 0:
        errors.append("No 'standard' learnset entries found across Pokédex")

    # Golden checks on MVP starters
    sp_map = {s["id"]: s for s in pokedex}
    golden = {
        "bulbasaur": (3, "rookie", ["Grass", "Poison"]),
        "charmander": (3, "rookie", ["Fire"]),
        "squirtle": (3, "rookie", ["Water"]),
        "pidgey": (3, "starter", ["Normal", "Flying"]),
        "rattata": (3, "starter", ["Normal"]),
        "pikachu": (4, "rookie", ["Electric"]),
    }
    for gid, (bhp, grk, gtypes) in golden.items():
        if gid not in sp_map:
            errors.append(f"Golden species missing: {gid}")
        else:
            gsp = sp_map[gid]
            if gsp["baseHp"] != bhp or gsp["suggestedRank"] != grk or gsp["types"] != gtypes:
                errors.append(f"Golden mismatch for {gid}: got hp={gsp['baseHp']} rk={gsp['suggestedRank']} types={gsp['types']}")

    for final_sid in ("metagross", "greninja-morfosintonia"):
        if final_sid not in sp_map:
            errors.append(f"Golden species missing: {final_sid}")
        elif sp_map[final_sid].get("evolutiveStage") != "Final":
            errors.append(
                f"Expected {final_sid} to have evolutiveStage='Final', got {sp_map[final_sid].get('evolutiveStage')!r}"
            )

    return errors


def main() -> int:
    if pymupdf is None:
        raise RuntimeError("pymupdf is required to extract data from the PDF.")
    pdf_path = find_pdf_path()
    print(f"Reading PDF: {pdf_path}")
    doc = pymupdf.open(str(pdf_path))

    abilities, norm_to_ab = extract_abilities(doc)
    print(f"Extracted Abilities: {len(abilities)}")

    moves, norm_to_mv = extract_moves(doc)
    print(f"Extracted Moves:     {len(moves)}")

    pokedex, stats = extract_pokedex(doc, norm_to_ab, norm_to_mv)
    print(f"Extracted Pokédex:   {len(pokedex)}")

    if stats["unmatched_abilities"]:
        print("\n[WARN] Unmatched ability tokens (top 30):")
        for k, c in stats["unmatched_abilities"].most_common(30):
            print(f"  {c:3d}x {k!r}")
    if stats["unmatched_moves"]:
        print("\n[WARN] Unmatched move tokens (top 40):")
        for k, c in stats["unmatched_moves"].most_common(40):
            print(f"  {c:3d}x {k!r}")
    if stats["dimension_fallbacks"]:
        print(f"\n[WARN] Species using fallback dimensions without override ({len(stats['dimension_fallbacks'])}):")
        for fb in stats["dimension_fallbacks"]:
            print(f"  {fb['id']} ({fb['name']}): {', '.join(fb['fallbacks'])}")

    errors = validate_datasets(abilities, moves, pokedex)
    if errors:
        print(f"\n[ERROR] Validation failed with {len(errors)} error(s):")
        for e in errors[:30]:
            print(" ", e)
        return 1

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    # Compact UTF-8 JSON keeps asset size fast (~1.5 MB total vs 5+ MB with indentation)
    (DATA_DIR / "abilities.json").write_text(
        json.dumps(abilities, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (DATA_DIR / "moves.json").write_text(
        json.dumps(moves, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (DATA_DIR / "pokedex.json").write_text(
        json.dumps(pokedex, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    for fn in ("abilities.json", "moves.json", "pokedex.json", "typeChart.json"):
        sz_kb = (DATA_DIR / fn).stat().st_size / 1024.0
        print(f"  Wrote public/data/{fn} ({sz_kb:.1f} KB)")

    print("\nValidation: ALL PASSED (0 broken references).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
