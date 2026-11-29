#!/usr/bin/env python3
"""Ajoute aux augments leur nom français officiel (client actuel, CommunityDragon fr_fr) et des termes
de recherche courants. Les augments propres au Set 19 n'existent pas encore dans le client extrait :
ils n'ont pas de nom français (champ `fr` absent), seulement leurs termes.

    python3 tools/augment_fr.py [--refresh]
"""
import json, pathlib, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools/.cache"
URL = "https://raw.communitydragon.org/latest/cdragon/tft/{}.json"
COMP_FR = {"B.F. Sword": "épée", "Recurve Bow": "arc", "Needlessly Large Rod": "baguette", "Tear of the Goddess": "larme",
           "Chain Vest": "cotte", "Negatron Cloak": "cape", "Giant's Belt": "ceinture", "Sparring Gloves": "gants"}
KIND_TERMS = {"éco": ["or", "économie", "eco"], "objets": ["objet", "item", "composant"], "combat": ["combat", "stats"],
              "trait": ["trait", "emblème"], "augment": ["augment"],
              "héros": ["héros", "hero"]}
GAIN_TERMS = {"xp": ["xp", "niveau", "level"], "actualisations": ["roll", "reroll", "actualisation"], "champion": ["champion", "unité"],
              "or": ["or", "gold"], "emblème": ["emblème", "emblem"], "artefact": ["artefact"]}


def load(lang, refresh):
    p = CACHE / f"tft_{lang}.json"
    if refresh or not p.exists():
        print("téléchargement", lang)
        req = urllib.request.Request(URL.format(lang), headers={"User-Agent": "tft-quick-coach/1.0"})
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(urllib.request.urlopen(req, timeout=300).read())
    return json.loads(p.read_text())


def main():
    refresh = "--refresh" in sys.argv
    en = load("en_us", refresh)
    fr = load("fr_fr", refresh)
    fr_by_api = {i["apiName"]: i.get("name") for i in fr["items"] if i.get("name")}
    champ_name = {c["id"]: c["name"] for c in json.loads((ROOT / "data/champions.json").read_text())}
    path = ROOT / "data/augments.json"
    augs = json.loads(path.read_text())
    n = 0
    for a in augs:
        apis = [i["apiName"] for i in en["items"] if (i.get("name") or "").lower() == a["name"].lower() and ("Augment" in i["apiName"] or "augments" in (i.get("icon") or ""))]
        names = [fr_by_api.get(x) for x in apis if fr_by_api.get(x) and "_" not in fr_by_api.get(x)]
        if names:
            a["fr"] = max(set(names), key=names.count)
            n += 1
        terms = set(KIND_TERMS.get(a.get("kind"), []))
        for gain in a.get("gains", []):
            terms.update(GAIN_TERMS.get(gain["type"], []))
        for c in a.get("components", []):
            terms.add(COMP_FR.get(c, c.lower()))
        if a.get("trait"):
            terms.add(a["trait"].lower())
        if a.get("hero"):
            terms.add(champ_name[a["hero"]].lower())
        a["terms"] = sorted(terms)
    path.write_text(json.dumps(augs, ensure_ascii=False, indent=1))
    print(f"{n} noms français sur {len(augs)} augments")


if __name__ == "__main__":
    main()
    import runpy; runpy.run_path(str(ROOT / "tools/make_manifest.py"))  # garder le manifeste cohérent
