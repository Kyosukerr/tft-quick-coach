#!/usr/bin/env python3
"""Ajoute à data/augments.json tout le catalogue d'augments du Set 19 (PBE), pas seulement ceux des guides.

Sources (CommunityDragon n'extrait pas encore le Set 19) :
  - tftraits.com/set19/augments : liste du Set 19 (nom, rang, rounds, catégories, icône)
  - blitz.gg/tft/set19/augments : texte de l'effet et trait lié (données du client PBE)
Les augments déjà présents gardent leur profil relu à la main (tools/augment_profiles.py) ;
ils reçoivent en plus rang, rounds, trait ou héros. Les autres reçoivent un profil déduit du texte
(confidence « texte PBE ») : type, champions donnés, trait, héros.

    python3 tools/set19_augments.py            # utilise le cache local
    python3 tools/set19_augments.py --refresh  # retélécharge les deux pages
"""
import html, json, pathlib, re, subprocess, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools/.cache"
PAGES = {"tftraits": ("https://tftraits.com/set19/augments/", "tftraits_set19_augments.html"),
         "blitz": ("https://blitz.gg/tft/set19/augments", "blitz_set19_augments.html")}
ICON_BASE = "https://tftraits.com"
TIER_FR = {"silver": "argent", "gold": "or", "prismatic": "prismatique"}
# Clé de trait Blitz → nom du trait dans data/traits.json, quand le texte ne le cite pas
TRAIT_KEY = {"DA_DemonVision19": "Rock", "DA_GlitterBomb19": "Hyperpop", "DA_Mosher19": "Emo", "DA_OceanSong19": "Beach Pop",
             "DA_Virtuosos19": "Classical", "DA_Heavenscale19": "Gu Feng"}


def page(key, refresh):
    url, name = PAGES[key]
    p = CACHE / name
    if refresh or not p.exists():
        print("téléchargement", url)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (tft-quick-coach, usage personnel)"})
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(urllib.request.urlopen(req, timeout=120).read())
    return p.read_text()


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower().replace("+", " plus ")).strip("-")


def tftraits_cards(text):
    cards = []
    for chunk in text.split('<a class="card" href="/set19/augments/')[1:]:
        attr = lambda k: (re.search(rf'data-{k}="([^"]*)"', chunk) or [None, ""])[1]
        name = re.search(r'<div class="name">(.*?)</div>', chunk, re.S)
        icon = re.search(r'<img[^>]*src="([^"?]+)', chunk)
        if not name:
            continue
        cards.append({"name": html.unescape(re.sub(r"<[^>]+>", "", name[1])).strip(), "tier": attr("tier"),
                      "rounds": attr("rounds").split(), "cats": attr("cats").split(), "icon": icon[1] if icon else None})
    return cards


def blitz_augments(text):
    out = {}
    pat = re.compile(r'\\"(DA_[A-Za-z0-9_]+)\\":(\{\\"description\\".*?\\"trait\\":(?:null|\\"[^\\]*\\")\})')
    for m in pat.finditer(text):
        try:
            out[m[1]] = json.loads(json.loads('"' + m[2] + '"'))
        except ValueError:
            pass
    return out


def clean(desc):
    s = re.sub(r"<br\s*/?>", " ", desc or "")
    s = re.sub(r"<Rules>.*?</Rules>", "", s) if "Tactician's Crown" in s or "Championship" in s else s
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def kind_of(cats, trait, hero):
    if hero: return "héros"
    if trait or "Trait" in cats or "GrantsEmblem" in cats: return "trait"
    if "RandomAugment" in cats: return "augment"
    if any(c in cats for c in ("Economic", "GrantsXP", "Reroll")): return "éco"
    if any(c.startswith("Grants") for c in cats): return "objets"
    return "combat"


def main():
    refresh = "--refresh" in sys.argv
    cards = tftraits_cards(page("tftraits", refresh))
    blitz_html = page("blitz", refresh)
    blitz = blitz_augments(blitz_html)
    # Rang réel : texture de fond de l'icône sur la page Blitz (argent, or, prismatique)
    # (ombre de l'icône : #477DCB argent, #A18E21 or ; texture « prismatic » pour prismatique)
    SHADOW = {"477DCB": "silver", "A18E21": "gold"}
    tier_of = {k: SHADOW[c] for c, k in re.findall(r"drop-shadow\(0 0 [\d.]+px #([0-9A-F]{6})\).{0,600}?augments/set19/(DA_[A-Za-z0-9_]+)\.webp", blitz_html, re.S) if c in SHADOW}
    tier_of.update({k: "prismatic" for k in re.findall(r'texture/prismatic\.webp".{0,400}?augments/set19/(DA_[A-Za-z0-9_]+)\.webp', blitz_html, re.S)})
    champs = json.loads((ROOT / "data/champions.json").read_text())
    traits = json.loads((ROOT / "data/traits.json").read_text())
    by_icon = {k.lower(): v for k, v in blitz.items()}
    by_name = {}
    for k, v in blitz.items():
        if not re.search(r"DA_18_|18_|Set18", k):
            by_name.setdefault(v["name"].lower(), v)
    champ_names = sorted(((c["name"].replace(" (", "|").split("|")[0], c["id"]) for c in champs), key=lambda x: -len(x[0]))
    trait_names = sorted((t["name"] for t in traits), key=len, reverse=True)

    path = ROOT / "data/augments.json"
    augs = json.loads(path.read_text())
    known = {a["name"].lower(): a for a in augs}
    taken_icons = {a["icon"] for a in augs if a.get("icon")}
    for a in augs:  # « Advanced Loan » et « Advanced Loan+ » avaient le même id
        a["id"] = slug(a["name"])
    added = 0
    for card in cards:
        icon_key = pathlib.Path(card["icon"] or "").stem.lower()
        src = by_icon.get(icon_key) or by_name.get(card["name"].lower()) or {}
        desc = clean(src.get("description"))
        hero = None
        if "Hero" in card["cats"] or "HeroAugment" in src.get("key", ""):
            m = re.match(r"DA_([A-Za-z]+)19_HeroAugment", src.get("key", ""))
            hero = next((cid for n, cid in champ_names if m and n.replace(" ", "").lower() == m[1].lower()), None)
        trait = None
        if src.get("trait") or "Trait" in card["cats"]:
            m = re.search(r"\b(?:Your|your) (.+?) (?:champions|units|unit|champion)\b", desc)
            trait = next((t for t in trait_names if m and t.lower() == m[1].lower()), None) \
                or next((t for t in trait_names if re.search(rf"\b{re.escape(t)}s?\b", desc)), None) \
                or TRAIT_KEY.get(src.get("trait"))
        elif "Prismatic Tour" in card["name"]:
            trait = next((t for t in trait_names if card["name"].startswith(t)), None)
        given = []
        for sentence in re.findall(r"Gain(?: an?| two| 2)? ([^.]*)", desc):
            given += [cid for n, cid in champ_names if re.search(rf"\b{re.escape(n)}\b", sentence)]
        given = list(dict.fromkeys(given))
        extra = {"tier": card["tier"], "tierFr": TIER_FR.get(card["tier"]), "rounds": card["rounds"], "cats": card["cats"],
                 "trait": trait, "hero": hero, "champions": given, "pbe": desc or None}
        a = known.get(card["name"].lower())
        if a:  # profil relu à la main : on garde son texte et ses champs, on complète
            a.update({k: v for k, v in extra.items() if k != "trait" or v})
            if a.get("set19"):  # augment Set 19 sans texte jusqu'ici
                a.update(desc=desc, note=None, set19=None)
                a.update(kind=kind_of(card["cats"], trait, hero), confidence="texte PBE", conditions=f"Lié au trait {trait}." if trait else None)
            continue
        dest = ROOT / f"assets/augments/{slug(card['name'])}.png"
        if f"assets/augments/{dest.name}" in taken_icons:  # fichier déjà pris par la variante + d'un guide
            dest = dest.with_name(f"{slug(card['name'])}-s19.png")
        if card["icon"] and not dest.exists():
            try:
                req = urllib.request.Request(ICON_BASE + card["icon"], headers={"User-Agent": "Mozilla/5.0 (tft-quick-coach)"})
                dest.write_bytes(urllib.request.urlopen(req, timeout=60).read())
            except Exception as e:
                print("  icône indisponible", card["name"], e)
        gains = [{"type": "champion", "value": next(c["name"] for c in champs if c["id"] == cid)} for cid in given]
        gold = re.search(r"Gain (\d+) gold", desc, re.I)
        if gold: gains.append({"type": "or", "value": gold[1]})
        if re.search(r"\bemblem\b", desc, re.I): gains.append({"type": "emblème", "value": "emblème"})
        a = {"id": slug(card["name"]), "name": card["name"], "desc": desc or None,
             "icon": f"assets/augments/{dest.name}" if dest.exists() else None,
             "kind": kind_of(card["cats"], trait, hero), "gains": gains, "components": [], "items": [], "transforms": None,
             "conditions": f"Lié au trait {trait}." if trait else (f"Transforme {next(c['name'] for c in champs if c['id'] == hero)}." if hero else None),
             "confidence": "texte PBE" if desc else "inconnu", **extra}
        if not desc: a["note"] = "Effet non trouvé dans les sources du Set 19."
        augs.append(a)
        known[card["name"].lower()] = a
        added += 1
    # Augments que Blitz connaît mais absents de la liste tftraits (ex. Cheat Code, Bulk Shipping)
    ROUNDS = {"Early": ["2-1"], "Mid": ["3-2"], "Late": ["4-2"]}
    for key, src in blitz.items():
        name = src.get("name") or ""
        if not name or re.search(r"DA_18_|18_|Set18", key) or name.lower() in known:
            continue
        if "Augment.Mode.ExcludeStandard" in src.get("tags", []):  # Double Up seulement
            continue
        tier = tier_of.get(src.get("icon") or key)
        rounds = [r for t in src.get("tags", []) for v, r in ROUNDS.items() if t == f"Augment.RoundVariant.{v}" for r in r]
        desc = clean(src.get("description"))
        trait = next((t for t in trait_names if re.search(rf"\b{re.escape(t)}s?\b", desc)), None) if src.get("trait") else None
        hero = None
        m = re.match(r"DA_([A-Za-z]+)19_HeroAugment", key)
        if m: hero = next((cid for n, cid in champ_names if n.replace(" ", "").lower() == m[1].lower()), None)
        dest = ROOT / f"assets/augments/{slug(name)}.png"
        if not dest.exists():
            try:  # icône WebP de Blitz convertie en PNG (sips, macOS)
                req = urllib.request.Request(f"https://blitz-cdn.blitz.gg/blitz/tft/augments/set19/{src.get('icon') or key}.webp", headers={"User-Agent": "Mozilla/5.0 (tft-quick-coach)"})
                tmp = dest.with_suffix(".webp")
                tmp.write_bytes(urllib.request.urlopen(req, timeout=60).read())
                subprocess.run(["sips", "-s", "format", "png", str(tmp), "--out", str(dest)], check=True, capture_output=True)
                tmp.unlink()
            except Exception as e:
                print("  icône indisponible", name, e)
                dest.with_suffix(".webp").unlink(missing_ok=True)
        gold = re.search(r"Gain (\d+) gold", desc, re.I)
        a = {"id": slug(name), "name": name, "desc": desc or None, "icon": f"assets/augments/{dest.name}" if dest.exists() else None,
             "kind": kind_of([], trait, hero), "gains": [{"type": "or", "value": gold[1]}] if gold else [], "components": [], "items": [], "transforms": None,
             "conditions": f"Lié au trait {trait}." if trait else None, "confidence": "texte du jeu" if desc else "inconnu",
             "tier": tier, "tierFr": TIER_FR.get(tier), "rounds": rounds, "cats": [], "trait": trait, "hero": hero, "champions": [], "pbe": desc or None}
        augs.append(a)
        known[name.lower()] = a
        added += 1
    for a in augs:
        for k in [k for k, v in a.items() if v is None and k in ("set19", "note", "trait", "hero")]:
            del a[k]
    augs.sort(key=lambda a: a["name"].lower())
    path.write_text(json.dumps(augs, ensure_ascii=False, indent=1))
    print(f"{added} augments Set 19 ajoutés, {len(augs)} au total ({len(cards)} dans la liste du Set 19)")
    print("  héros :", ", ".join(f"{a['name']} → {a['hero']}" for a in augs if a.get("hero")))
    print("  trait non reconnu :", ", ".join(a["name"] for a in augs if a.get("kind") == "trait" and not a.get("trait") and "Trait" in a.get("cats", [])) or "aucun")


if __name__ == "__main__":
    main()
