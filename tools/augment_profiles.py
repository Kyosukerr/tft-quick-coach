#!/usr/bin/env python3
"""Profils structurés des augments (data/augments.json), relus à la main à partir du texte du jeu.

Champs ajoutés à chaque augment :
  kind        : "éco" | "objets" | "combat" | "trait" | "augment"
  gains       : ce que l'augment donne, [{type, value, when}] — type : or, xp, actualisations,
                champion, composant, objet, artefact, emblème, augment
  components  : composants exacts donnés (pour le moteur)
  items       : objets complets exacts donnés (pour le moteur)
  transforms  : ce que l'augment modifie sur le banc ou le plateau (ou null)
  conditions  : ce qu'il faut remplir pour en profiter (ou null)
  confidence  : "texte du jeu" (client actuel, valeurs à revérifier au patch) | "inconnu"
Lancé automatiquement par tools/build_assets.py ; peut aussi être lancé seul.
"""
import json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent

def g(type_, value=None, when=None):
    return {k: v for k, v in {"type": type_, "value": value, "when": when}.items() if v is not None}

# nom : (kind, gains, components, items, transforms, conditions)
P = {
 "Advanced Loan": ("éco", [g("or", "20")], [], [], None, "Ton prochain augment sera d'un rang inférieur."),
 "Advanced Loan+": ("éco", [g("or", "33")], [], [], None, "Ton prochain augment sera d'un rang inférieur."),
 "All That Shimmers": ("objets", [g("artefact", "un artefact qui rapporte de l'or"), g("objet", "Magnetic Remover")], [], [], None, None),
 "Ascension": ("combat", [], [], [], None, "Bonus de dégâts seulement après plusieurs secondes de combat."),
 "Augmented Power": ("augment", [g("augment", "prochain augment d'un rang supérieur")], [], [], None, None),
 "Backup Bows": ("objets", [g("composant", "Recurve Bow"), g("composant", "2 Recurve Bow", "après 1000 attaques de l'équipe")], ["Recurve Bow"], [], None, "Les 2 arcs suivants demandent beaucoup d'attaques."),
 "Baron's Lair": ("objets", [g("objet", "un objet de tank au hasard")], [], [], None, "Bonus AD/AP de l'équipe après 8 s de combat."),
 "Birthday Present": ("éco", [g("champion", "un champion 2★", "à chaque niveau gagné"), g("or", "1", "à chaque niveau gagné")], [], [], None, "Rapporte en montant de niveau."),
 "Birthday Reunion": ("éco", [g("or", "1"), g("champion", "2-coûts 2★", "niveau 5"), g("objet", "Thief's Gloves", "niveau 7"), g("champion", "5-coûts 2★", "niveau 9")], [], ["Thief's Gloves"], None, "Rapporte surtout si tu atteins les niveaux 7 et 9."),
 "Bodyguard Training": ("combat", [], [], [], None, "Armure et RM pour l'équipe, plus forts aux niveaux élevés."),
 "Booster Pack": ("éco", [g("champion", "12 or de champions, dont une 3-coûts")], [], [], None, None),
 "Booster Pack++": ("éco", [g("champion", "26 or de champions, dont une 5-coûts")], [], [], None, None),
 "Boxing Lessons": ("combat", [], [], [], None, "PV pour l'équipe selon le nombre d'alliés au premier rang."),
 "Buried Treasures III": ("objets", [g("composant", "un composant au hasard", "maintenant puis à plusieurs rounds")], [], [], None, None),
 "Carve a Path": ("objets", [g("composant", "B.F. Sword"), g("composant", "2 B.F. Sword", "après beaucoup de dégâts physiques")], ["B.F. Sword"], [], None, "Les 2 épées suivantes demandent des dégâts physiques."),
 "Champ Delivery+": ("éco", [g("champion", "des 3-coûts", "maintenant et 6 rounds plus tard")], [], [], None, None),
 "Cluttered Mind": ("éco", [g("champion", "4 champions 1-coût"), g("xp", "3", "si ton banc est plein après un combat")], [], [], None, "Garder le banc plein."),
 "Comeback Story": ("combat", [], [], [], None, "Plus fort quand tu as perdu beaucoup de PV."),
 "Commerce Core": ("éco", [g("actualisations", "16", "maintenant"), g("actualisations", "3", "à chaque round")], [], [], None, None),
 "Cooking Pot": ("objets", [g("objet", "Frying Pan")], [], [], None, "PV permanents via les porteurs de Poêle ou Spatule."),
 "Cry Me A River": ("objets", [g("composant", "Tear of the Goddess")], ["Tear of the Goddess"], [], None, "Régénération de mana pour l'équipe."),
 "Cybernetic Implants": ("objets", [g("composant", "B.F. Sword")], ["B.F. Sword"], [], None, "Bonus PV et AD pour les unités qui portent un objet."),
 "Cybernetic Uplink": ("objets", [g("composant", "Tear of the Goddess")], ["Tear of the Goddess"], [], None, "Bonus PV et mana pour les unités qui portent un objet."),
 "Deadlier Blades": ("objets", [g("objet", "Deathblade")], [], ["Deathblade"], None, "L'AD de la Deathblade grandit avec les éliminations."),
 "Deadlier Caps": ("objets", [g("objet", "Rabadon's Deathcap")], [], ["Rabadon's Deathcap"], None, "L'AP de la Deathcap grandit."),
 "Duo Queue": ("éco", [g("champion", "2 champions 5-coûts au hasard"), g("composant", "2 copies d'un composant au hasard")], [], [], None, None),
 "Early Learnings": ("combat", [], [], [], None, "AD/AP qui grandit après chaque combat ; double pour les 1-coût."),
 "Epic Rolldown": ("éco", [g("actualisations", "20", "en atteignant le niveau 8")], [], [], None, "Atteindre le niveau 8."),
 "Flowing Tears": ("objets", [g("composant", "Tear of the Goddess"), g("composant", "2 Tear of the Goddess", "après beaucoup de mana dépensé")], ["Tear of the Goddess"], [], None, None),
 "Focused Fire": ("combat", [], [], [], None, "AD qui grandit pendant le combat."),
 "Gilded Steel": ("éco", [g("champion", "2 champions 5-coûts non tanks")], [], [], None, "Bonus de résistance si une 5-coûts est posée."),
 "Glass Cannon II": ("combat", [], [], [], None, "Rang arrière : moins de PV au départ, plus de dégâts."),
 "Group Hug II": ("combat", [], [], [], None, "Résistances selon les alliés adjacents : plateau groupé."),
 "Heroic Grab Bag": ("éco", [g("champion", "2 duplicateurs (3-coûts ou moins)"), g("or", "5")], [], [], None, None),
 "Heroic Grab Bag++": ("éco", [g("champion", "2 duplicateurs (3-coûts ou moins)"), g("or", "14")], [], [], None, None),
 "Hold the Line": ("combat", [], [], [], None, "Bonus pour les 2 rangs arrière selon les alliés au premier rang."),
 "Infinity Protection": ("objets", [g("or", "3"), g("objet", "Infinity Force", "au stage 3-7")], [], [], None, None),
 "Late Game Scaling": ("éco", [g("xp", "2", "à chaque round de combat contre un joueur")], [], [], None, "Bonus pour les 5-coûts."),
 "Late Game Specialist": ("éco", [g("or", "27", "en atteignant le niveau 9")], [], [], None, "Atteindre le niveau 9."),
 "Legion of Threes": ("trait", [g("emblème", "un emblème au hasard")], [], [], None, "Bonus pour les 3-coûts et les porteurs d'emblème."),
 "Level Up!": ("éco", [g("xp", "12", "maintenant"), g("xp", "2 de plus", "à chaque achat d'XP")], [], [], None, None),
 "Luxury Subscription": ("éco", [g("champion", "une 5-coûts et une 1-coût 2★"), g("or", "7"), g("champion", "le même lot", "aux 2 stages suivants")], [], [], None, None),
 "Money Hungry": ("éco", [g("or", "7", "maintenant puis à chaque stage")], [], [], None, None),
 "NO SCOUT NO PIVOT": ("combat", [], [], [], "Les champions qui ont combattu ne peuvent plus être mis sur le banc ni vendus.", "Bonus qui grandissent après chaque combat ; plateau figé."),
 "Pandora's Bench": ("éco", [g("or", "6")], [], [], "Au début de chaque round, les champions des 3 cases de droite du banc se transforment en champions au hasard du même coût.", "Utile pour chercher des unités précises (reroll)."),
 "Pandora's Items II+": ("objets", [g("composant", "des composants au hasard"), g("or", "un peu d'or")], [], [], "Au début de chaque round, les objets sur ton banc sont tirés au hasard.", "Garde sur le banc seulement les objets que tu acceptes de perdre."),
 "Patient Study": ("éco", [g("xp", "2 si victoire, 3 si défaite", "après chaque combat contre un joueur")], [], [], None, None),
 "Prismatic Ticket": ("éco", [g("actualisations", "45 % de chance d'une actualisation gratuite", "à chaque actualisation")], [], [], None, "Rentable si tu roules beaucoup."),
 "Promised Protection": ("objets", [g("objet", "Protector's Vow")], [], ["Protector's Vow"], None, None),
 "Seraphim's Staff": ("objets", [g("objet", "Archangel's Staff")], [], ["Archangel's Staff"], None, None),
 "Small Grab Bag": ("objets", [g("composant", "2 composants au hasard")], [], [], None, None),
 "Solo Leveling": ("combat", [], [], [], "Pendant 5 combats, ton équipe se limite à un seul champion très renforcé.", "Risqué : 5 combats à un seul champion."),
 "Solo Plate": ("objets", [g("objet", "Gargoyle Stoneplate")], [], ["Gargoyle Stoneplate"], None, None),
 "Speedy Double Kill": ("objets", [g("objet", "Guinsoo's Rageblade"), g("or", "40", "quand 2 joueurs sont éliminés")], [], ["Guinsoo's Rageblade"], None, None),
 "Spirit of Redemption": ("objets", [g("objet", "Spirit Visage")], [], ["Spirit Visage"], None, None),
 "Spreading Roots+": ("trait", [g("emblème", "2 emblèmes au hasard"), g("objet", "Reforger"), g("or", "2")], [], [], None, None),
 "Staffsmith": ("objets", [g("objet", "2 objets complets à base de Needlessly Large Rod")], ["Needlessly Large Rod"], [], None, None),
 "Sword Overflow": ("objets", [g("composant", "4 B.F. Sword")], ["B.F. Sword"], [], None, None),
 "Swordsmith": ("objets", [g("objet", "2 objets complets à base de B.F. Sword")], ["B.F. Sword"], [], None, None),
 "Trade Sector": ("éco", [g("actualisations", "1 gratuite", "à chaque round"), g("or", "4")], [], [], None, None),
 "Verticality II": ("combat", [], [], [], None, "Bonus par allié partageant un trait : plateau vertical."),
 "Wand Overflow": ("objets", [g("composant", "4 Needlessly Large Rod")], ["Needlessly Large Rod"], [], None, None),
}

CREDIT = re.compile(r"\s*(\?\s*)?([A-Z][\w.' &-]+ (Championship|Tactician's Crown|Open)(, \d{4})?)\s*$")


def apply():
    path = ROOT / "data/augments.json"
    augs = json.loads(path.read_text())
    missing = []
    for a in augs:
        if a.get("desc"):
            a["desc"] = CREDIT.sub("", a["desc"]).replace(" ?", "").strip()
        if a.get("set19") and a["name"] not in P:
            a.update(kind="trait", gains=[], components=[], items=[], transforms=None,
                     conditions=f"Lié au trait {a.get('trait')}.", confidence="inconnu")
            continue
        prof = P.get(a["name"])
        if not prof:
            missing.append(a["name"])
            continue
        kind, gains, comps, items, transforms, conditions = prof
        a.update(kind=kind, gains=gains, components=comps, items=items, transforms=transforms,
                 conditions=conditions, confidence="texte du jeu")
    path.write_text(json.dumps(augs, ensure_ascii=False, indent=1))
    if missing:
        print("Profils manquants :", ", ".join(missing))
    print(len(augs) - len(missing), "augments structurés sur", len(augs))


if __name__ == "__main__":
    apply()
    import runpy; runpy.run_path(str(ROOT / "tools/make_manifest.py"))  # garder le manifeste cohérent
