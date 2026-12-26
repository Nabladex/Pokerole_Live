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

POKEDEX_EXPLICIT_EN_MAP: dict[str, str] = {
    "necrozma-ali-dellaurora": "Necrozma Dawn Wings",
}

# Canonical IT item ID -> official EN Corebook v3.0 PDF item title (pp. 122-133)
ITEM_PDF_MAP: dict[str, str] = {
    # Poké Balls (p. 126)
    "poke-ball": "Poké Ball",
    "great-ball": "Great Ball",
    "ultra-ball": "Ultra Ball",
    "dusk-ball": "Dusk Ball",
    "fast-ball": "Fast Ball",
    "heavy-ball": "Heavy Ball",
    "quick-ball": "Quick Ball",
    "luxury-ball": "Luxury Ball",
    "master-ball": "Master Ball",
    # Healing Items (pp. 122, 124)
    "pozione": "Potion",
    "superpozione": "Super Potion",
    "iperpozione": "Hyper Potion",
    "pozione-max": "Max Potion",
    "ricarica-totale": "Full Restore",
    "revitalizzante": "Revive",
    "revitalizzante-max": "Max Revive",
    # Status Ailment Heals (p. 122)
    "antidoto": "Antidote",
    "antigelo": "Ice Heal",
    "antiparalisi": "Paralyze Heal",
    "antiscottatura": "Burn Heal",
    "sveglia": "Awakening",
    "cura-totale": "Full Heal",
    # Berries (p. 123)
    "baccarancia": "Oran Berry",
    "baccacedro": "Sitrus Berry",
    "baccaprugna": "Lum Berry",
    "baccaliegia": "Cheri Berry",
    "baccastagna": "Chesto Berry",
    "baccapesca": "Pecha Berry",
    "baccafrago": "Rawst Berry",
    "baccaperina": "Aspear Berry",
    "baccaki": "Persim Berry",
    # Energy Drinks (p. 125)
    "acqua-fresca": "Fresh Water",
    "gassosa": "Soda Pop",
    "limonata": "Lemonade",
    "latte-mumu": "MooMoo Milk",
    # Food / Care (p. 127)
    "cibo-pokemon": "Dry Food",
    "cibo-high-performance": "High-Performance Food",
    "cibo-gourmet": "Gourmet Food",
    # Elemental Stones (p. 129)
    "pietrafocaia": "Fire Stone",
    "pietraidrica": "Water Stone",
    "pietratuono": "Thunder Stone",
    "pietrafoglia": "Leaf Stone",
    "pietralunare": "Moon Stone",
    "pietrasolare": "Sun Stone",
    "pietragelo": "Ice Stone",
    "pietrabrillo": "Shiny Stone",
    "pietralbore": "Dawn Stone",
    "neropietra": "Dusk Stone",
    # Held Items (pp. 131-133)
    "acqua-magica": "Mystic Water",
    "carbonella": "Charcoal",
    "miracolseme": "Miracle Seed",
    "calamita": "Magnet",
    "cinturanera": "Black Belt",
    "cucchiaio-torto": "Twisted Spoon",
    "beccaffilato": "Sharp Beak",
    "dente-di-drago": "Dragon Fang",
    "eviolite": "Eviolite",
    "avanzi": "Leftovers",
    "focalnastro": "Focus Sash",
    "assorbisfera": "Life Orb",
    "bendascelta": "Choice Band",
    "lentiscelta": "Choice Specs",
    "stolascelta": "Choice Scarf",
    "bitorzolelmo": "Rocky Helmet",
    "scarponi-robust": "Heavy-Duty Boots",
    "fiammosfera": "Flame Orb",
    "tossicsfera": "Toxic Orb",
    "ferropalla": "Iron Ball",
    "facilsaglio": "Ring Target",
    "sciarpa-seta": "Silk Scarf",
    "argenpolvere": "Silver Powder",
    "occhialineri": "Black Glasses",
    "piuma-fatata": "Fairy Wings",
    "spettrotarga": "Spell Tag",
    "sabbia-soffice": "Soft Sand",
    "gelomai": "Never-Melt Ice",
    "velenaculeo": "Poison Barb",
    "pietradura": "Hard Stone",
    "metalcoperta": "Metal Coat",
    "vigorerba": "Power Herb",
    "erbachiara": "White Herb",
    "palloncino": "Air Balloon",
    "vulneropolizza": "Weakness Policy",
    "grandilente": "Wide Lens",
    "visierantisabbia": "Safety Goggles",
    "roccia-di-re": "King's Rock",
    # Vitamins (p. 128)
    "ps-su": "HP Up",
    "proteina": "Protein",
    "ferro": "Iron",
    "calcio": "Calcium",
    "zinco": "Zinc",
    "carburante": "Carbos",
    "pp-su": "PP Up",
    "caramella-rara": "Rare Candy",
}

# Items in public/data/items.json added outside the main PDF item tables (pp. 122-133):
# extra Poké Balls, TMs/TRs, Advanced Battle key/held items (pp. 616-628),
# weather rocks / extra held items, and trade-evolution items.
# Translations strictly follow Pokérole Corebook v3.0 terminology.
ITEM_SUPPLEMENTAL_EN: dict[str, dict[str, str]] = {
    # Additional Poké Balls
    "net-ball": {
        "name": "Net Ball",
        "description": "Effective on Water- and Bug-Type Pokémon.",
        "effect": "4 dice seal (+4 against Water- or Bug-Type targets, max 8).",
    },
    "dive-ball": {
        "name": "Dive Ball",
        "description": "Designed for catching Pokémon in aquatic environments.",
        "effect": "4 dice seal (+4 in water or underwater, max 8).",
    },
    "timer-ball": {
        "name": "Timer Ball",
        "description": "Becomes more effective as the battle drags on.",
        "effect": "4 dice seal (+1 for every 2 Rounds elapsed, max 9).",
    },
    "heal-ball": {
        "name": "Heal Ball",
        "description": "A restorative ball for injured Pokémon.",
        "effect": "4 dice seal. Fully restores HP and heals Status Ailments upon capture.",
    },
    "repeat-ball": {
        "name": "Repeat Ball",
        "description": "A Poké Ball that works better on species you have already caught.",
        "effect": "4 dice seal (+4 if you already own the species, max 8).",
    },
    "premier-ball": {
        "name": "Premier Ball",
        "description": "A commemorative Poké Ball received as a bonus or at special events.",
        "effect": "4 dice seal (commemorative Poké Ball).",
    },
    "nest-ball": {
        "name": "Nest Ball",
        "description": "A Poké Ball designed for catching young or inexperienced Pokémon.",
        "effect": "8 dice seal against Starter or Rookie Rank targets, otherwise 4 dice.",
    },
    "safari-ball": {
        "name": "Safari Ball",
        "description": "A camouflaged Poké Ball used in the Safari Zone.",
        "effect": "Special 6 dice seal.",
    },
    "dynamax-ball": {
        "name": "Dynamax Ball",
        "description": "A Poké Ball enhanced with Galar particles.",
        "effect": "8 dice seal against Dynamax or Gigantamax Pokémon, otherwise 4 dice.",
    },
    # TMs & TRs (p. 130)
    "mt-fulmine": {
        "name": "TM Thunderbolt",
        "description": "A Technical Machine containing the guide to teach Thunderbolt.",
        "effect": "Teaches Thunderbolt to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    "mt-lanciafiamme": {
        "name": "TM Flamethrower",
        "description": "A Technical Machine containing the guide to teach Flamethrower.",
        "effect": "Teaches Flamethrower to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    "mt-surf": {
        "name": "TM Surf",
        "description": "A Technical Machine containing the guide to teach Surf.",
        "effect": "Teaches Surf to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    "mt-protezione": {
        "name": "TM Protect",
        "description": "A defensive Technical Machine containing the guide to teach Protect.",
        "effect": "Teaches Protect to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    "mt-aeroassalto": {
        "name": "TM Aerial Ace",
        "description": "A Technical Machine containing the guide to teach Aerial Ace.",
        "effect": "Teaches Aerial Ace to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    "mt-tuononda": {
        "name": "TM Thunder Wave",
        "description": "A status Technical Machine containing the guide to teach Thunder Wave.",
        "effect": "Teaches Thunder Wave to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    "mt-forbice-x": {
        "name": "TR X-Scissor",
        "description": "A single-use Technical Record containing X-Scissor.",
        "effect": "Teaches X-Scissor to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    "mt-sbadiglio": {
        "name": "TR Yawn",
        "description": "A single-use Technical Record containing Yawn.",
        "effect": "Teaches Yawn to a compatible Pokémon (within the Insight + 3 move limit).",
    },
    # Advanced Battle Key Items & Care (pp. 616-628)
    "pietrachiave": {
        "name": "Key Stone",
        "description": "A mysterious stone set in a Trainer's accessory that resonates with a Mega Stone.",
        "effect": "Allows activating and maintaining Mega Evolution in battle (up to 10 charges per rest).",
    },
    "cerchio-z": {
        "name": "Z-Ring",
        "description": "A sacred Alolan bracelet that channels Z-Power between Trainer and Pokémon.",
        "effect": "Allows unleashing a Z-Move with a held Z-Crystal (1 free use per day; 1 Z-Crystal per battle; repeating on the same day costs 3 Will Points for both Trainer and Pokémon).",
    },
    "polsino-dynamax": {
        "name": "Dynamax Band",
        "description": "A Galarian device fitted with a Wishing Star to control Dynamax energy.",
        "effect": "Allows activating Dynamax or Gigantamax at an active Power Spot (lasts 3 Rounds).",
    },
    "terasfera": {
        "name": "Tera Orb",
        "description": "A crystalline Paldean orb that awakens the Terastal phenomenon.",
        "effect": "Allows Terastallizing a Pokémon (once per battle).",
    },
    "funghi-dynamax": {
        "name": "Max Mushrooms",
        "description": "Rare mushrooms infused with Galar particles found on the Isle of Armor.",
        "effect": "Toggles the Gigantamax Factor on a compatible Pokémon.",
    },
    # Mega Stone, Tera Crystal & 18 Z-Crystals
    "megapietra": {
        "name": "Mega Stone",
        "description": "A resonant gem tied to a specific species capable of Mega Evolution.",
        "effect": "When held by a species with a Mega form and paired with a Key Stone, allows Mega Evolution in battle.",
    },
    "teracristallo": {
        "name": "Tera Crystal",
        "description": "A Paldean crystalline gem that resonates with Terastallization.",
        "effect": "When held by a Pokémon and paired with a Tera Orb in the Bag, allows Terastallization in battle.",
    },
    "normium-z": {
        "name": "Normalium Z",
        "description": "A Z-Crystal that channels Normal-Type energy.",
        "effect": "Allows turning a Normal-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "pirium-z": {
        "name": "Firium Z",
        "description": "A Z-Crystal that channels Fire-Type energy.",
        "effect": "Allows turning a Fire-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "idrium-z": {
        "name": "Waterium Z",
        "description": "A Z-Crystal that channels Water-Type energy.",
        "effect": "Allows turning a Water-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "herbium-z": {
        "name": "Grassium Z",
        "description": "A Z-Crystal that channels Grass-Type energy.",
        "effect": "Allows turning a Grass-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "electrium-z": {
        "name": "Electrium Z",
        "description": "A Z-Crystal that channels Electric-Type energy.",
        "effect": "Allows turning an Electric-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "glacium-z": {
        "name": "Icium Z",
        "description": "A Z-Crystal that channels Ice-Type energy.",
        "effect": "Allows turning an Ice-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "luctium-z": {
        "name": "Fightinium Z",
        "description": "A Z-Crystal that channels Fighting-Type energy.",
        "effect": "Allows turning a Fighting-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "venenium-z": {
        "name": "Poisonium Z",
        "description": "A Z-Crystal that channels Poison-Type energy.",
        "effect": "Allows turning a Poison-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "terrium-z": {
        "name": "Groundium Z",
        "description": "A Z-Crystal that channels Ground-Type energy.",
        "effect": "Allows turning a Ground-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "volantium-z": {
        "name": "Flyinium Z",
        "description": "A Z-Crystal that channels Flying-Type energy.",
        "effect": "Allows turning a Flying-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "psichium-z": {
        "name": "Psychium Z",
        "description": "A Z-Crystal that channels Psychic-Type energy.",
        "effect": "Allows turning a Psychic-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "insectium-z": {
        "name": "Buginium Z",
        "description": "A Z-Crystal that channels Bug-Type energy.",
        "effect": "Allows turning a Bug-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "petrium-z": {
        "name": "Rockium Z",
        "description": "A Z-Crystal that channels Rock-Type energy.",
        "effect": "Allows turning a Rock-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "spectrium-z": {
        "name": "Ghostium Z",
        "description": "A Z-Crystal that channels Ghost-Type energy.",
        "effect": "Allows turning a Ghost-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "draconium-z": {
        "name": "Dragonium Z",
        "description": "A Z-Crystal that channels Dragon-Type energy.",
        "effect": "Allows turning a Dragon-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "obscurium-z": {
        "name": "Darkinium Z",
        "description": "A Z-Crystal that channels Dark-Type energy.",
        "effect": "Allows turning a Dark-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "metallium-z": {
        "name": "Steelium Z",
        "description": "A Z-Crystal that channels Steel-Type energy.",
        "effect": "Allows turning a Steel-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    "folium-z": {
        "name": "Fairium Z",
        "description": "A Z-Crystal that channels Fairy-Type energy.",
        "effect": "Allows turning a Fairy-Type Move into a Z-Move (+3 Damage Dice, once per battle, requires a Z-Ring).",
    },
    # Extra Held Items
    "corpetto-assalto": {
        "name": "Assault Vest",
        "description": "Tactical armor that shields against special attacks.",
        "effect": "Increase Sp. Defense by 2.",
    },
    "conchinella": {
        "name": "Shell Bell",
        "description": "A resonant shell that absorbs energy from the user's attacks.",
        "effect": "Whenever the holder deals at least 1 damage with an attacking move, heal 1 HP.",
    },
    "palla-fumo": {
        "name": "Smoke Ball",
        "description": "An orb that releases a thick screen of smoke.",
        "effect": "Guarantees escape from any battle against wild Pokémon.",
    },
    "rocciaumida": {
        "name": "Damp Rock",
        "description": "A porous waterlogged stone that prolongs rainstorms.",
        "effect": "Extends the duration of Rain created by the holder by +3 Rounds.",
    },
    "rocciacalda": {
        "name": "Heat Rock",
        "description": "A glowing hot stone that intensifies sunlight.",
        "effect": "Extends the duration of Sunny weather created by the holder by +3 Rounds.",
    },
    "roccialiscia": {
        "name": "Smooth Rock",
        "description": "A stone worn smooth by desert winds.",
        "effect": "Extends the duration of Sandstorm created by the holder by +3 Rounds.",
    },
    "rocciafredda": {
        "name": "Icy Rock",
        "description": "A frigid stone that fuels blizzards.",
        "effect": "Extends the duration of Hail/Snow created by the holder by +3 Rounds.",
    },
    "mentalerba": {
        "name": "Mental Herb",
        "description": "A calming herb that frees the mind from outside influence.",
        "effect": "Single use: automatically cures Infatuation, Taunt, and Encore.",
    },
    "creta-luce": {
        "name": "Light Clay",
        "description": "A luminescent clay that reinforces light barriers.",
        "effect": "Extends the duration of Reflect, Light Screen, and Aurora Veil by +3 Rounds (from 4 to 7 Rounds).",
    },
    "fangopece": {
        "name": "Black Sludge",
        "description": "Toxic sludge that invigorates Poison-Type Pokémon.",
        "effect": "At the end of the Round: heals 1 HP for Poison-Type Pokémon, otherwise deals 1 damage to the holder.",
    },
    "bandana": {
        "name": "Focus Band",
        "description": "A woven red headband that instills fierce determination.",
        "effect": "When the holder would drop to 0 HP, roll 1d6: on a success (4-6), remain at 1 HP instead.",
    },
    # Additional Evolution Items (p. 129 Held Items / Trading Machines)
    "pietraovale": {
        "name": "Oval Stone",
        "description": "A smooth, egg-shaped stone beloved by Happiny.",
        "effect": "Evolutionary item that triggers the evolution of Happiny into Chansey.",
    },
    "elettrorizzatore": {
        "name": "Electirizer",
        "description": "A device packed with a high-voltage electric charge.",
        "effect": "Trade evolution item: triggers the evolution of Electabuzz into Electivire when held during a trade.",
    },
    "magmatore": {
        "name": "Magmarizer",
        "description": "A thermal container filled with pure magma.",
        "effect": "Trade evolution item: triggers the evolution of Magmar into Magmortar when held during a trade.",
    },
    "copertura": {
        "name": "Protector",
        "description": "Protective armor of incredible hardness.",
        "effect": "Trade evolution item: triggers the evolution of Rhydon into Rhyperior when held during a trade.",
    },
    "dubbiodisco": {
        "name": "Dubious Disc",
        "description": "A transparent disc overflowing with unstable data.",
        "effect": "Trade evolution item: triggers the evolution of Porygon2 into Porygon-Z when held during a trade.",
    },
    "squama-drago": {
        "name": "Dragon Scale",
        "description": "An iridescent scale shed by an ancient Dragon-Type Pokémon.",
        "effect": "Trade evolution item: triggers the evolution of Seadra into Kingdra when held during a trade.",
    },
    "upgrade": {
        "name": "Up-Grade",
        "description": "An upgrade device developed by Silph Co.",
        "effect": "Trade evolution item: triggers the evolution of Porygon into Porygon2 when held during a trade.",
    },
    "dente-abissi": {
        "name": "Deep Sea Tooth",
        "description": "A razor-sharp fang from the ocean depths.",
        "effect": "Trade evolution item: triggers the evolution of Clamperl into Huntail when held during a trade.",
    },
    "squama-abissi": {
        "name": "Deep Sea Scale",
        "description": "A glowing pink scale from the abyssal trenches.",
        "effect": "Trade evolution item: triggers the evolution of Clamperl into Gorebyss when held during a trade.",
    },
    "squama-bella": {
        "name": "Prism Scale",
        "description": "A colorful, captivating scale that shimmers in the light.",
        "effect": "Trade evolution item: triggers the evolution of Feebas into Milotic when held during a trade.",
    },
    "bustina-aromi": {
        "name": "Sachet",
        "description": "A pouch filled with sweet floral fragrances.",
        "effect": "Trade evolution item: triggers the evolution of Spritzee into Aromatisse when held during a trade.",
    },
    "dolcespuma": {
        "name": "Whipped Dream",
        "description": "A soft, sugary treat beloved by Swirlix.",
        "effect": "Trade evolution item: triggers the evolution of Swirlix into Slurpuff when held during a trade.",
    },
    "terrorpanno": {
        "name": "Reaper Cloth",
        "description": "A tattered cloth imbued with eerie spectral energy.",
        "effect": "Trade evolution item: triggers the evolution of Dusclops into Dusknoir when held during a trade.",
    },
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
    # Strip ASCII control characters left over from PDF extraction (e.g. \x03 ETX)
    t = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", t)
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

            # Clean EN display name (strip accidental "Type: ..." bleed from header row)
            clean_name = re.sub(r"\s*Type\s*:.*$", "", name, flags=re.IGNORECASE).strip()
            clean_name = re.sub(r"^UB-\s+", "UB-", clean_name)

            # Evolution info (stats_x_range below abilities, excluding mini #dex badges)
            evo_body_lines = sorted(
                [
                    l for l in band_lines
                    if stats_x_range[0] <= l[0] < stats_x_range[1]
                    and l[1] >= y_evo_start - 1.0
                    and l[1] < by1 - 2.0
                    and l[4] < 16.5
                    and not (l[4] <= 7.8 and re.fullmatch(r"#\d+", l[5].strip()))
                    and not re.fullmatch(r"#\d+", l[5].strip())
                    and not re.match(
                        r"^(?:HP|Base|Suggested\s*Rank.*|Starter|Rookie|Beginner|Standard|Amateur|Ace|Pro|Master|Champion|\d+)\s*:?$",
                        l[5],
                        re.IGNORECASE,
                    )
                ],
                key=lambda l: (l[1], l[0]),
            )
            evo_info = join_wrapped_lines([l[5] for l in evo_body_lines])
            if evo_info == "Evolutive Stage: Second. Second Stage. Evolves With: Thunder Stone. Evolve con a Thunder Stone.":
                evo_info = "Evolutive Stage: Second. Evolves With: Thunder Stone."

            # Description / dexEntry (title_x_range below HEIGHT / WEIGHT)
            hw_lines = [
                l for l in band_lines
                if title_x_range[0] <= l[0] < title_x_range[1]
                and (
                    re.match(r"^(?:HEIGHT|WEIGHT)\b", l[5], re.IGNORECASE)
                    or re.search(r"\d+(?:[.,]\d+)?\s*(?:m\s*/|kg\s*/|lbs)", l[5], re.IGNORECASE)
                )
            ]
            desc_y_min = (max(l[3] for l in hw_lines) - 1.0) if hw_lines else (top_cand[3] + 95.0)
            raw_desc_lines = sorted(
                [
                    l for l in band_lines
                    if title_x_range[0] <= l[0] < title_x_range[1]
                    and l[1] >= desc_y_min
                    and l[1] < by1 - 1.0
                    and l[4] <= 11.0
                    and not re.match(r"^(?:HEIGHT|WEIGHT)\b", l[5], re.IGNORECASE)
                    and not re.search(r"\d+(?:[.,]\d+)?\s*(?:m\s*/|kg\s*/|lbs)", l[5], re.IGNORECASE)
                ],
                key=lambda l: (l[1], l[0]),
            )
            desc_texts = [l[5] for l in raw_desc_lines]
            # Skip short species category subtitle (e.g. "Seed Pokémon", "Lizard Pokémon")
            if len(desc_texts) > 1 and re.search(r"Pok[eé]mon$", desc_texts[0]) and len(desc_texts[0]) <= 36:
                desc_texts = desc_texts[1:]
            dex_entry = join_wrapped_lines(desc_texts)

            cards.append({
                "dexNumber": dex_num,
                "name": name,
                "cleanName": clean_name,
                "slug": slugify(clean_name),
                "abilities": en_ab_list,
                "moves": en_mv_list,
                "dexEntry": dex_entry,
                "evolutionInfo": evo_info,
                "page": pno,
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
            # Match by explicit map or slug/name first
            used_en: set[int] = set()
            for sp in it_list:
                sp_id = sp.get("id", "")
                explicit_en = POKEDEX_EXPLICIT_EN_MAP.get(sp_id)
                sp_slug = slugify(explicit_en or sp.get("name", ""))
                sp_alnum = alnum_key(explicit_en or sp.get("name", ""))
                matched_idx: int | None = None
                for i, card in enumerate(en_list):
                    if i in used_en:
                        continue
                    card_name = card.get("cleanName") or card["name"]
                    if card["slug"] == sp_slug or alnum_key(card_name) == sp_alnum:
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
# 6. Extract EN Items (pp. 122 - 133) & build items / pokedex overlays
# ---------------------------------------------------------------------------

ITEM_SKIP_TITLES = {
    "Item", "Held Item", "Price", "Effect", "Size", "Rarity",
    "Increases", "Seal", "Potency",
}

POKEBALL_EFFECT_EN: dict[str, str] = {
    "poke-ball": "4 dice seal.",
    "great-ball": "6 dice seal.",
    "ultra-ball": "8 dice seal.",
    "dusk-ball": "4 dice seal (+4 in a cave and/or +5 at nighttime).",
    "fast-ball": "Seal potency equals the target's Dexterity score (max 9 dice).",
    "heavy-ball": "4 dice seal (+1 for every 50 lbs / 25 kg of the target, max +5).",
    "quick-ball": "9 dice seal on the 1st Round, reduced by 2 each Round that passes.",
    "luxury-ball": "4 dice seal. Any Pokémon caught with this ball increases its Happiness score by 1.",
    "master-ball": "Guaranteed catch without rolling dice.",
}

POTION_EFFECT_EN: dict[str, str] = {
    "pozione": "2 Units (1 unit heals 1 HP; 2 units heal 1 Lethal Damage; stabilizes a fainted Pokémon).",
    "superpozione": "4 Units (1 unit heals 1 HP, max 3 HP/Round in battle; 2 units heal 1 Lethal Damage).",
    "iperpozione": "14 Units (1 unit heals 1 HP, max 3 HP/Round in battle; 2 units heal 1 Lethal Damage).",
    "pozione-max": "Restore Full HP (bypasses in-battle healing limits; the Pokémon cannot restore health further until the next day).",
    "ricarica-totale": "Restore Full HP & Heal all Status Ailments (bypasses in-battle healing limits; the Pokémon cannot restore health further until the next day).",
}

FOOD_EFFECT_EN: dict[str, str] = {
    "cibo-pokemon": "Feeds one Pokémon for a full day.",
    "cibo-high-performance": "Feeds one Pokémon and adds 2 dice to its next Training Roll.",
    "cibo-gourmet": "Feeds one Pokémon; regular feeding increases Happiness faster.",
}

VITAMIN_EFFECT_EN: dict[str, str] = {
    "ps-su": "Increases Base HP by 2 Points for 30 days (does not stack with the same vitamin).",
    "proteina": "Increases Strength by 1 Point for 30 days (within Attribute Limits; does not stack with the same vitamin).",
    "ferro": "Increases Defense by 1 Point for 30 days (does not stack with the same vitamin).",
    "calcio": "Increases Special by 1 Point for 30 days (within Attribute Limits; does not stack with the same vitamin).",
    "zinco": "Increases Sp. Defense by 1 Point for 30 days (does not stack with the same vitamin).",
    "carburante": "Increases Dexterity by 1 Point for 30 days (within Attribute Limits; does not stack with the same vitamin).",
    "pp-su": "Increases Will by 2 Points for 30 days (does not stack with the same vitamin).",
    "caramella-rara": "Permanently increases any Attribute/Trait by 1 Point (can exceed Attribute Limits; max 1 per Pokémon).",
}


def extract_en_items(doc: pymupdf.Document) -> dict[str, dict[str, Any]]:
    """Extract official English items from EN Corebook v3.0 tables (pp. 122-133)."""
    extracted: dict[str, dict[str, Any]] = {}

    # Pages 122-129: Standard 2-column item tables
    for pno in range(122, 130):
        td = doc[pno - 1].get_text("dict")
        bt_lines: list[tuple[float, float, float, float, float, str]] = []
        for b in td["blocks"]:
            if b["type"] != 0:
                continue
            for l in b["lines"]:
                spans = [s for s in l["spans"] if s["text"].strip() and "BlissfulThinking" in s["font"]]
                if not spans:
                    continue
                txt = join_spans(spans)
                if not txt:
                    continue
                x0, y0, x1, y1 = l["bbox"]
                sz = max(s["size"] for s in spans)
                bt_lines.append((x0, y0, x1, y1, sz, txt))

        for col_idx, (cx0, cx1) in enumerate([(0.0, 305.0), (305.0, 610.0)]):
            col_lines = [l for l in bt_lines if cx0 <= l[0] < cx1]
            tx_max = 100.0 if col_idx == 0 else 390.0
            titles = sorted(
                [
                    l for l in col_lines
                    if l[4] >= 15.0
                    and l[0] < tx_max
                    and l[5] not in ITEM_SKIP_TITLES
                    and not re.fullmatch(r"[\d,]+", l[5])
                ],
                key=lambda l: l[1],
            )
            # Pre-assign effect-column lines to their nearest item title in this column
            eff_by_row: dict[int, list[tuple[float, float, float, float, float, str]]] = defaultdict(list)
            if pno not in (127, 129) and titles:
                eff_x_min = 166.0 if col_idx == 0 else 452.0
                eff_x_max = 228.0 if col_idx == 0 else 532.0
                first_ty = titles[0][1]
                for l in col_lines:
                    if not (eff_x_min <= l[0] < eff_x_max):
                        continue
                    if l[1] < first_ty - 16.0:
                        continue
                    if l[5] in ITEM_SKIP_TITLES:
                        continue
                    best_i = min(range(len(titles)), key=lambda idx: abs(l[1] - (titles[idx][1] + 10.0)))
                    if abs(l[1] - (titles[best_i][1] + 10.0)) <= 45.0:
                        eff_by_row[best_i].append(l)

            for i, t in enumerate(titles):
                ty = t[1]
                next_ty = titles[i + 1][1] if i + 1 < len(titles) else (ty + 90.0)
                row_y_max = min(next_ty - 4.0, ty + 88.0)
                if pno in (127, 129):
                    desc_x_max = 240.0 if col_idx == 0 else 535.0
                    desc_ls = sorted(
                        [l for l in col_lines if l[1] > ty + 14.0 and l[1] < row_y_max and l[0] < desc_x_max],
                        key=lambda l: l[1],
                    )
                    eff_ls: list[tuple[float, float, float, float, float, str]] = []
                else:
                    desc_x_max = 166.0 if col_idx == 0 else 452.0
                    desc_ls = sorted(
                        [l for l in col_lines if l[1] > ty + 14.0 and l[1] < row_y_max and l[0] < desc_x_max],
                        key=lambda l: l[1],
                    )
                    eff_ls = sorted(eff_by_row.get(i, []), key=lambda l: l[1])
                desc = join_wrapped_lines([l[5] for l in desc_ls])
                eff = join_wrapped_lines([l[5] for l in eff_ls])
                name = clean_text(t[5])
                extracted[name] = {
                    "name": name,
                    "description": desc,
                    "effect": eff,
                    "page": pno,
                }

    # Pages 131-133: Held Items (2 columns, description + effect combined in left text box)
    for pno in range(131, 134):
        td = doc[pno - 1].get_text("dict")
        bt_lines = []
        for b in td["blocks"]:
            if b["type"] != 0:
                continue
            for l in b["lines"]:
                spans = [s for s in l["spans"] if s["text"].strip() and "BlissfulThinking" in s["font"]]
                if not spans:
                    continue
                txt = join_spans(spans)
                if not txt:
                    continue
                x0, y0, x1, y1 = l["bbox"]
                sz = max(s["size"] for s in spans)
                bt_lines.append((x0, y0, x1, y1, sz, txt))

        for col_idx, (cx0, cx1) in enumerate([(0.0, 305.0), (305.0, 610.0)]):
            col_lines = [l for l in bt_lines if cx0 <= l[0] < cx1]
            tx_max = 100.0 if col_idx == 0 else 390.0
            body_x_max = 198.0 if col_idx == 0 else 490.0
            titles = sorted(
                [
                    l for l in col_lines
                    if l[4] >= 15.0
                    and l[0] < tx_max
                    and l[5] not in ITEM_SKIP_TITLES
                ],
                key=lambda l: l[1],
            )
            for i, t in enumerate(titles):
                ty = t[1]
                next_ty = titles[i + 1][1] if i + 1 < len(titles) else (ty + 68.0)
                body_ls = sorted(
                    [
                        l for l in col_lines
                        if l[1] > ty + 14.0
                        and l[1] < min(next_ty - 4.0, ty + 66.0)
                        and l[0] < body_x_max
                    ],
                    key=lambda l: l[1],
                )
                body = join_wrapped_lines([l[5] for l in body_ls])
                # Fix known PDF span-order quirk on Eviolite (p. 132)
                body = body.replace(
                    "Increase Defense and Sp. by 1. Defense of a 1st or 2nd stage Pokémon.",
                    "Increase Defense and Sp. Defense of a 1st or 2nd stage Pokémon by 1.",
                )
                name = clean_text(t[5])
                extracted[name] = {
                    "name": name,
                    "description": "",
                    "effect": body,
                    "page": pno,
                }

    return extracted


def build_items_overlay(
    it_items: list[dict[str, Any]],
    en_pdf_items: dict[str, dict[str, Any]],
) -> tuple[dict[str, dict[str, str]], list[str], list[str]]:
    """Build 1:1 EN overlay for public/data/items.json (160/160)."""
    out: dict[str, dict[str, str]] = {}
    from_pdf: list[str] = []
    from_supplemental: list[str] = []

    for it in it_items:
        iid = it["id"]
        if iid in ITEM_PDF_MAP:
            pdf_title = ITEM_PDF_MAP[iid]
            pdf_item = en_pdf_items.get(pdf_title)
            if pdf_item is None:
                raise RuntimeError(f"Expected PDF item '{pdf_title}' for id '{iid}' not found")
            name_en = pdf_item["name"]
            desc_en = pdf_item["description"]
            eff_en = pdf_item["effect"]

            if iid in POKEBALL_EFFECT_EN:
                eff_en = POKEBALL_EFFECT_EN[iid]
            elif iid in POTION_EFFECT_EN:
                eff_en = POTION_EFFECT_EN[iid]
            elif iid in FOOD_EFFECT_EN:
                eff_en = FOOD_EFFECT_EN[iid]
            elif iid in VITAMIN_EFFECT_EN:
                eff_en = VITAMIN_EFFECT_EN[iid]
            elif it.get("category") == "evolution" and not eff_en:
                eff_en = "Triggers evolution in compatible species."
            elif it.get("category") == "berry":
                # Keep PDF mechanical effect and mention auto-consume when held (p. 123)
                if eff_en and not eff_en.endswith("."):
                    eff_en += "."
                if it.get("autoTriggerCondition") == "hp_below_50":
                    eff_en = f"{eff_en} When held, automatically consumed when HP drops below half."
                elif it.get("autoTriggerCondition") == "status_ailment":
                    eff_en = f"{eff_en} When held, automatically consumed when the status is inflicted."
            elif eff_en and not eff_en.endswith("."):
                eff_en += "."

            entry: dict[str, str] = {"name": name_en}
            if desc_en:
                entry["description"] = desc_en
            entry["effect"] = eff_en or desc_en
            out[iid] = entry
            from_pdf.append(iid)
        elif iid in ITEM_SUPPLEMENTAL_EN:
            sup = ITEM_SUPPLEMENTAL_EN[iid]
            entry = {"name": sup["name"]}
            if sup.get("description"):
                entry["description"] = sup["description"]
            entry["effect"] = sup["effect"]
            out[iid] = entry
            from_supplemental.append(iid)

    return out, from_pdf, from_supplemental


def should_include_species_en_name(it_name: str, en_name: str) -> bool:
    """Include `name` in pokedex EN overlay only when `species.name` differs meaningfully
    (e.g. Italian form/Paradox/UB names or `Tipo:` artifacts), without overwriting
    already-English disambiguated form suffixes like `Deoxys (Psychic) 2`."""
    if not en_name or it_name == en_name:
        return False
    # If IT name is just the EN name plus an English parenthetical disambiguator, keep IT name
    if it_name.startswith(en_name + " (") and not re.search(r"\b(Nucleo|Tipo|Cavaliere)\b", it_name):
        return False
    return True


def build_pokedex_overlay(
    it_pokedex: list[dict[str, Any]],
    dex_pairs: list[tuple[dict[str, Any], dict[str, Any]]],
) -> dict[str, dict[str, str]]:
    """Build EN overlay for public/data/pokedex.json keyed by canonical species id."""
    pair_by_id: dict[str, dict[str, Any]] = {sp["id"]: card for sp, card in dex_pairs}
    out: dict[str, dict[str, str]] = {}

    for sp in it_pokedex:
        sid = sp["id"]
        card = pair_by_id.get(sid)
        if not card:
            continue
        entry: dict[str, str] = {}
        en_name = card.get("cleanName") or card.get("name") or ""
        if should_include_species_en_name(sp.get("name", ""), en_name):
            entry["name"] = en_name
        dex_entry = card.get("dexEntry") or ""
        if dex_entry:
            entry["dexEntry"] = dex_entry
        evo_info = card.get("evolutionInfo") or ""
        if evo_info:
            entry["evolutionInfo"] = evo_info
        if entry:
            out[sid] = entry

    return out


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(description="Extract EN overlays from Pokérole Corebook v3.0 PDF.")
    parser.add_argument("--pdf", default="/tmp/EN_Pokerole_Corebook_v3.pdf", help="Path to EN Corebook PDF")
    parser.add_argument("--write", action="store_true", help="Write public/data/en/{abilities,moves,items,pokedex}.json")
    parser.add_argument("--report", action="store_true", help="Print diagnostic matching report")
    args = parser.parse_args()

    pdf_path = Path(args.pdf)
    if not pdf_path.exists():
        print(f"ERROR: PDF not found at {pdf_path}", file=sys.stderr)
        return 1

    it_abilities = json.loads((PUBLIC_DATA_DIR / "abilities.json").read_text(encoding="utf-8"))
    it_moves = json.loads((PUBLIC_DATA_DIR / "moves.json").read_text(encoding="utf-8"))
    it_items = json.loads((PUBLIC_DATA_DIR / "items.json").read_text(encoding="utf-8"))
    it_pokedex = json.loads((PUBLIC_DATA_DIR / "pokedex.json").read_text(encoding="utf-8"))
    engine_aliases = load_engine_ability_aliases()

    doc = pymupdf.open(str(pdf_path))
    en_abilities = extract_en_abilities(doc)
    en_moves = extract_en_moves(doc)
    en_cards = extract_en_pokedex_refs(doc, en_abilities, en_moves)
    dex_pairs = align_pokedex_cards(it_pokedex, en_cards)
    en_pdf_items = extract_en_items(doc)

    ab_matched, ab_unmatched, ab_unused = match_abilities(it_abilities, en_abilities, dex_pairs, engine_aliases)
    mv_matched, mv_unmatched, mv_unused = match_moves(it_moves, en_moves, dex_pairs)
    items_out, items_from_pdf, items_from_sup = build_items_overlay(it_items, en_pdf_items)
    pokedex_out = build_pokedex_overlay(it_pokedex, dex_pairs)

    if args.report or not args.write:
        print(f"EN PDF extracted: {len(en_abilities)} abilities, {len(en_moves)} moves, {len(en_pdf_items)} items, {len(en_cards)} pokedex cards (aligned {len(dex_pairs)}/{len(it_pokedex)})")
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

        print(f"Items matched: {len(items_out)}/{len(it_items)} (from PDF: {len(items_from_pdf)}, supplemental Corebook 3.0 map: {len(items_from_sup)})")
        missing_items = [it["id"] for it in it_items if it["id"] not in items_out]
        if missing_items:
            print(f"  Missing items ({len(missing_items)}): {missing_items}")

        n_dex = sum(1 for v in pokedex_out.values() if v.get("dexEntry"))
        n_evo = sum(1 for v in pokedex_out.values() if v.get("evolutionInfo"))
        n_name = sum(1 for v in pokedex_out.values() if v.get("name"))
        print(f"Pokédex overlay: {len(pokedex_out)}/{len(it_pokedex)} entries (dexEntry: {n_dex}, evolutionInfo: {n_evo}, name overrides: {n_name})")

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

        for fname, payload, total in (
            ("abilities.json", ab_out, len(it_abilities)),
            ("moves.json", mv_out, len(it_moves)),
            ("items.json", items_out, len(it_items)),
            ("pokedex.json", pokedex_out, len(it_pokedex)),
        ):
            out_path = EN_OUT_DIR / fname
            raw_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            out_path.write_bytes(raw_bytes)
            print(
                f"Wrote {out_path.relative_to(ROOT_DIR)}: {len(payload)}/{total} entries, "
                f"{len(raw_bytes)} B raw, {len(gzip.compress(raw_bytes))} B gzip"
            )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
