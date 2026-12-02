#!/usr/bin/env python3
"""Construit data/items.json, data/augments.json et télécharge les icônes (portraits, objets, augments).

Source : CommunityDragon (https://raw.communitydragon.org), données extraites du client.
À relancer après chaque modification de data/comps.json qui ajoute un objet ou un augment :

    python3 tools/build_assets.py            # utilise le cache local s'il existe
    python3 tools/build_assets.py --refresh  # retélécharge les données CommunityDragon

Les icônes déjà présentes ne sont pas retéléchargées.
Le Set 19 n'est pas encore extrait par CommunityDragon (29/11/2026) : les portraits viennent des
icônes de champions League of Legends ou d'anciens sets TFT ; les recettes d'objets sont celles
des objets standards actuels.
"""
import json, pathlib, re, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools/.cache"
RAW = "https://raw.communitydragon.org/latest"
TFT_JSON = f"{RAW}/cdragon/tft/en_us.json"
CHAMP_SUMMARY = f"{RAW}/plugins/rcp-be-lol-game-data/global/default/v1/champion-summary.json"
CHAMP_ICON = f"{RAW}/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/{{}}.png"

# Portraits hors LoL : icône d'un ancien set TFT (même personnage)
TFT_PORTRAITS = {
    "kobuko": "assets/characters/tft14_kobuko/hud/tft14_kobuko_square.tex",
    "tibbers": "assets/characters/tft14_annietibbers/hud/tft14_annietibbers_square.tex",
    "alune": "assets/characters/tft18_alune/hud/tft18_alune_square.tex",
    "smeech": "assets/characters/tft13_gremlin/hud/tft13_gremlin_square.tex",
    "baron-nashor": "assets/characters/tft16_baronnashor/hud/tft16_baronnashor_square.tex",
}
LOL_NAME = {"akali-kda": "Akali", "akali-true-damage": "Akali"}

COMPONENTS = ["B.F. Sword", "Recurve Bow", "Needlessly Large Rod", "Tear of the Goddess",
              "Chain Vest", "Negatron Cloak", "Giant's Belt", "Sparring Gloves", "Spatula", "Frying Pan"]
COMPONENT_FR = {"B.F. Sword": "Épée", "Recurve Bow": "Arc", "Needlessly Large Rod": "Baguette", "Tear of the Goddess": "Larme",
                "Chain Vest": "Cotte", "Negatron Cloak": "Cape", "Giant's Belt": "Ceinture", "Sparring Gloves": "Gants",
                "Spatula": "Spatule", "Frying Pan": "Poêle"}
# Familles d'objets pour le moteur (direction de jeu)
ITEM_TAGS = {
    "B.F. Sword": ["AD"], "Recurve Bow": ["AS"], "Needlessly Large Rod": ["AP"], "Tear of the Goddess": ["AP", "MANA"],
    "Chain Vest": ["TANK"], "Negatron Cloak": ["TANK"], "Giant's Belt": ["TANK"], "Sparring Gloves": ["AD", "CRIT"],
}
ITEM_ALIAS = {"Hand of Justice": "Hand Of Justice"}  # orthographe CommunityDragon
# Effets modifiés par le patch 19.1 (notes Riot du 1/12/2026), pas encore dans CommunityDragon
ITEM_DESC_19_1 = {
    "Bloodthirster": "Once per combat at low Health, gain a 25% max Health Shield that lasts up to 5 seconds. Gain 15% Omnivamp.",
    "Blue Buff": "Combat start: gain 10 Mana. Increased Mana regeneration.",
    "Crownguard": "Combat Start: Gain a 25% max Health Shield for 8 seconds. Gain 20% increased healing and shielding from all sources.",
    "Deathblade": "Gain an additional 15% Attack Damage from all sources.",
    "Rabadon's Deathcap": "Gain an additional 15% Ability Power from all sources.",
    "Titan's Resolve": "Gain 2% Attack Damage and 2% Ability Power when attacking or taking damage, stacking up to 25 times. At full stacks, gain 15% bonus Health and immunity to crowd control.",
}
AUG_ALIAS = {"Hold the Line": "Hold the Line", "Cybernetic Uplink": "Cybernetic Uplink", "Glass Cannon II": "Glass Cannon II",
             "Money Hungry": "Money Hungry"}
# Augments propres au Set 19, absents de CommunityDragon
SET19_AUGMENTS = {
    "Light Up the Sky": {"trait": "Ionic Spark", "note": "Augment Ionic Spark du Set 19, recommandé par TFTAcademy pour la compo Ionic Spark. Effet exact non publié dans les sources consultées."},
}


def get(url, dest=None):
    req = urllib.request.Request(url, headers={"User-Agent": "tft-quick-coach/1.0 (usage personnel)"})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
    if dest:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    return data


def cached_json(name, url, refresh):
    p = CACHE / name
    if refresh or not p.exists():
        print("téléchargement", url)
        get(url, p)
    return json.loads(p.read_text())


def tex_png(path):
    return f"{RAW}/game/{path.lower().replace('.tex', '.png').replace('.dds', '.png')}"


def fetch_icon(url, dest):
    if dest.exists() and dest.stat().st_size > 0:
        return True
    try:
        get(url, dest)
        return True
    except Exception as e:  # icône manquante : l'appli affiche des initiales
        print("  icône indisponible", dest.name, e)
        return False


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def clean_desc(desc, effects):
    if not desc:
        return ""
    def var(m):
        key = m.group(1)
        mult = 1
        if "*" in key:
            key, f = key.split("*", 1)
            try:
                mult = float(f)
            except ValueError:
                pass
        v = effects.get(key)
        if v is None:
            for k, val in effects.items():
                if k.lower() == key.lower():
                    v = val
        if isinstance(v, (int, float)):
            v = v * mult
            return str(int(v)) if float(v).is_integer() else f"{v:.2f}".rstrip("0").rstrip(".")
        return "?"
    s = re.sub(r"@([A-Za-z0-9_.:*]+)@", var, desc)
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"%i:[a-zA-Z]+%", "", s)
    s = re.sub(r"\(\?\)|\s{2,}", " ", s)
    return s.strip()


def main():
    refresh = "--refresh" in sys.argv
    tft = cached_json("tft_en_us.json", TFT_JSON, refresh)
    summary = cached_json("champion-summary.json", CHAMP_SUMMARY, refresh)
    champs = json.loads((ROOT / "data/champions.json").read_text())
    comps = json.loads((ROOT / "data/comps.json").read_text())["comps"]

    # --- Portraits
    by_name = {c["name"].lower(): c["id"] for c in summary}
    for c in champs:
        dest = ROOT / f"assets/champions/{c['id']}.png"
        if c["id"] in TFT_PORTRAITS:
            ok = fetch_icon(tex_png(TFT_PORTRAITS[c["id"]]), dest)
        else:
            lol_id = by_name.get(LOL_NAME.get(c["id"], c["name"]).lower())
            ok = bool(lol_id) and fetch_icon(CHAMP_ICON.format(lol_id), dest)
        c["icon"] = f"assets/champions/{c['id']}.png" if ok else None
    (ROOT / "data/champions.json").write_text(json.dumps(champs, ensure_ascii=False, indent=1))

    # --- Objets : composants + tous les objets standards à 2 composants + objets cités par les compos
    items = tft["items"]
    std = {}
    for it in items:
        api, name = it.get("apiName", ""), it.get("name") or ""
        if not api.startswith("TFT_Item_") or "Corrupted" in api or "Free" in api or not it.get("icon"):
            continue
        if name in COMPONENTS or len(it.get("composition") or []) == 2:
            std.setdefault(name, it)
    api_to_name = {it["apiName"]: {v: k for k, v in ITEM_ALIAS.items()}.get(n, n) for n, it in std.items()}
    cited = set()
    for comp in comps:
        for key in ("carry", "carry2", "tank"):
            if comp.get(key):
                cited.update(comp[key]["items"]); cited.update(comp[key].get("alt", []))
        for h in comp.get("holders", []):
            cited.update(h["items"])
        for e in comp.get("early", []):
            cited.update(e.get("items", []))
        cited.update(comp.get("itemPrio", []))
    out = []
    rev = {v: k for k, v in ITEM_ALIAS.items()}
    for name in sorted({rev.get(n, n) for n in std} | cited):
        if name.startswith("Emblème"):
            trait = name.replace("Emblème ", "")
            out.append({"id": slug(name), "name": name, "kind": "emblem", "trait": trait, "recipe": [], "icon": None, "tags": []})
            continue
        cd_name = ITEM_ALIAS.get(name, name)
        it = std.get(cd_name) or next((i for i in items if i.get("name") == cd_name and i.get("icon")
                                     and (i["apiName"].startswith("TFT") or i["apiName"].startswith("DA_"))), None)
        if not it:
            print("  objet inconnu de CommunityDragon :", name)
            out.append({"id": slug(name), "name": name, "kind": "other", "recipe": [], "icon": None, "tags": []})
            continue
        recipe = [api_to_name.get(a, a) for a in (it.get("composition") or [])]
        kind = "component" if name in COMPONENTS else ("completed" if len(recipe) == 2 else "artifact")
        tags = sorted({t for comp_name in (recipe or [name]) for t in ITEM_TAGS.get(comp_name, [])})
        dest = ROOT / f"assets/items/{slug(name)}.png"
        ok = fetch_icon(tex_png(it["icon"]), dest)
        out.append({"id": slug(name), "name": name, "fr": COMPONENT_FR.get(name), "kind": kind, "recipe": recipe,
                    "icon": f"assets/items/{slug(name)}.png" if ok else None, "tags": tags,
                    "desc": ITEM_DESC_19_1.get(name) or clean_desc(it.get("desc"), it.get("effects") or {})[:260]})
    order = {n: i for i, n in enumerate(COMPONENTS)}
    out.sort(key=lambda x: (x["kind"] != "component", order.get(x["name"], 99), x["name"]))
    (ROOT / "data/items.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(len(out), "objets")

    # --- Augments cités par les compos
    aug_items = [i for i in items if ("Augment" in i.get("apiName", "") or "/augments/" in (i.get("icon") or "").lower()) and i.get("name")]
    def find_aug(name):
        cands = [i for i in aug_items if i["name"].lower() == name.lower() and not i["name"].startswith("TFT")]
        cands.sort(key=lambda i: (i["apiName"].startswith("DA_") is False and "DoubleUp" in i["apiName"],
                                  -int((re.search(r"TFT(\d+)", i["apiName"]) or [0, 0])[1] or 0)))
        return cands[0] if cands else None
    names = sorted({a for comp in comps for a in comp.get("augments", [])})
    augs = []
    for name in names:
        if name in SET19_AUGMENTS:
            extra = SET19_AUGMENTS[name]
            augs.append({"id": slug(name), "name": name, "desc": None, "icon": None, "trait": extra["trait"], "note": extra["note"], "set19": True})
            continue
        it = find_aug(AUG_ALIAS.get(name, name))
        if not it:
            print("  augment inconnu :", name)
            augs.append({"id": slug(name), "name": name, "desc": None, "icon": None, "note": "Description non trouvée dans CommunityDragon."})
            continue
        desc = clean_desc(it.get("desc"), it.get("effects") or {})
        dest = ROOT / f"assets/augments/{slug(name)}.png"
        ok = fetch_icon(tex_png(it["icon"]), dest)
        augs.append({"id": slug(name), "name": name, "desc": desc[:320], "icon": f"assets/augments/{slug(name)}.png" if ok else None})
    (ROOT / "data/augments.json").write_text(json.dumps(augs, ensure_ascii=False, indent=1))
    print(len(augs), "augments,", sum(1 for c in champs if c["icon"]), "portraits sur", len(champs))


if __name__ == "__main__":
    main()
    import augment_profiles  # profils structurés relus à la main
    augment_profiles.apply()
    import set19_augments  # tout le catalogue Set 19 (PBE), pas seulement les augments des guides
    set19_augments.main()
    import augment_fr  # noms français officiels + termes de recherche
    augment_fr.main()
    import runpy; runpy.run_path(str(ROOT / "tools/make_manifest.py"))  # garder le manifeste cohérent
