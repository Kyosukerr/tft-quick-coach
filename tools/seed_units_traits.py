#!/usr/bin/env python3
"""Génère data/champions.json et data/traits.json (Set 19 « Prismatic Tour », PBE).

Sources (relevées le 29/11/2026) :
- tft.ninja/sets/19/units — fichiers PBE build 19.1.0.6018196 (23/11/2026) : coûts et traits.
- tftsense.gg (19/11/2026) : recoupement coûts/traits.
- senseos.gg/guides/tft/set-19-traits et set-19-unlocks (20/11/2026) : paliers et déblocages chiffrés.
- tftcoach.com/set-19 (23/11/2026) : déblocages (sans chiffres) pour recoupement.

Ce script n'est à relancer que pour repartir de zéro : ensuite, éditer directement les JSON.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

# cost | name | traits | pos (front/back) | lol icon name (None = pas de portrait LoL)
UNITS = """
1|Elise|Ionic Spark,Frontman|front
1|Gnar|Pentakill,Trickshot|back
1|Katarina|Classical,Slayer|front
1|Kayn|Heartsteel,Slayer|front
1|Kennen|True Damage,Bodyguard|front
1|Kobuko|Hyperpop,Frontman|front
1|Lillia|K/DA,Bodyguard|front
1|Neeko|K/DA,Encore,Prodigy|back
1|Olaf|Pentakill,Rock,Juggernaut|front
1|Sett|Heartsteel,Frontman|front
1|Taric|Beach Pop,Juggernaut|front
1|Varus|Rock,Encore|back
1|Yunara|Ionic Spark,Swiftstriker|back
1|Ziggs|Hyperpop,Arcanist,Swiftstriker|back
1|Zoe|Beach Pop,Arcanist|back
2|Annie|Ionic Spark,Arcanist,Juggernaut|front
2|Ashe|Beach Pop,Swiftstriker|back
2|Camille|Rock,Slayer|front
2|Ezreal|Heartsteel,Encore|back
2|Gragas|K/DA,Juggernaut|front
2|Illaoi|Illbeats,Frontman|front
2|Jax|EDM,Bodyguard,Swiftstriker|front
2|Karthus|Pentakill,Arcanist|back
2|Lucian|Jazz,Hitmaker,Encore|back
2|Lulu|Hyperpop,Choreographer|back
2|Lux|Ionic Spark,Prodigy|back
2|Nasus|Classical,Bodyguard|front
2|Qiyana|True Damage,Renegade|front
2|Renata Glasc|Classical,Choreographer|back
2|Renekton|Beach Pop,Frontman|front
2|Samira|Classical,Renegade,Trickshot|back
2|Seraphine|Indie|back
2|Tristana|Hyperpop,Hitmaker|back
3|Amumu|Emo|front
3|Bard|Jazz,Swiftstriker|back
3|Braum|Illbeats,Juggernaut|front
3|Briar|Ionic Spark,Slayer|front
3|Draven|Illbeats,Trickshot|back
3|Ekko|True Damage,Juggernaut,Prodigy|front
3|Evelynn|K/DA,Renegade|front
3|Galio|Jazz,Frontman|front
3|K'Sante|Heartsteel,Bodyguard|front
3|Kai'Sa|K/DA,Trickshot|back
3|Malzahar|Composer,Prodigy|back
3|Senna|True Damage,Hitmaker|back
3|Swain|Rock,Arcanist,Frontman|front
3|Syndra|Beach Pop,Choreographer|back
3|Tibbers|Ionic Spark,Bodyguard|front
3|Viego|Pentakill,Choreographer,Slayer|front
4|Ahri|K/DA,Choreographer|back
4|Alistar|Country|front
4|Alune|Heartsteel,Manager,Prodigy|back
4|Aurora|Ionic Spark,Renegade|back
4|Garen|Synthwave,Choreographer|front
4|Graves|Beach Pop,Renegade|back
4|Jhin|Classical,Encore|back
4|Jinx|Ionic Spark,Hitmaker|back
4|Kayle|Pentakill,Swiftstriker|back
4|Leona|K/DA,Bodyguard,Manager|front
4|Locke|Rock,Swiftstriker|front
4|Mel|R&B,Arcanist|back
4|Shyvana|Ionic Spark,Frontman|front
4|Thresh|Classical,Frontman|front
4|Vayne|Rock,Trickshot|back
4|Wukong|Gu Feng|front
4|Xayah|Gu Feng,Hitmaker|back
4|Yasuo|True Damage,Slayer|front
4|Yone|Heartsteel,Slayer|front
4|Yorick|Pentakill,Juggernaut|front
4|Yuumi|Illbeats,Encore|back
4|Zac|Beach Pop,Juggernaut|front
5|Akali (K/DA)|K/DA|front
5|Akali (True Damage)|True Damage,Freestyle|front
5|Aphelios|Heartsteel|back
5|Dr. Mundo|Record Mogul,Manager|front
5|Gwen|Ionic Spark,Melodic Heart|front
5|Janna|Windblessed,Gu Feng,Prodigy|back
5|Lee Sin|Gu Feng|front
5|Miss Fortune|8-Bit,Hitmaker|back
5|Mordekaiser|Pentakill|front
5|Nidalee|Mariachi,Choreographer|back
5|Nunu & Willump|Disco,Frontman|front
5|Pyke|Rock,Renegade|front
5|Rell|R&B,Beat Master|front
5|Taliyah|Beach Pop,Encore|back
5|Teemo|Hyperpop,Hype Man|back
5|Twisted Fate|Tango,Trickshot|back
5|Vi|EDM,Juggernaut|front
5|Vladimir|Classical,Arcanist|back
5|Zeri|Goth,Swiftstriker|back
7|Baron Nashor|One Monster Band|front
7|Rakan|Boy Band,Choreographer|front
7|Smeech|Jazz,Slayer|front
7|Sona|Producer,Collab|back
"""

# Déblocages : condition, niveau joueur minimum, conseil, fiabilité.
# "pbe" = chiffré par SenseOS (20/11), concordant avec tftcoach ; "contesté" = sources contradictoires.
U = {
 "Baron Nashor": ("Posséder les 5 Instruments mystiques (Composer) et que ton meilleur Malzahar inflige 60 000 dégâts.", None, "Joue Malzahar en reroll, achète chaque instrument dès qu'il sort.", "pbe"),
 "Rakan": ("Une série de 4 victoires ET une série de 3 défaites, au niveau 8 ou plus.", 8, "Rare à provoquer : ne le force pas, c'est un bonus.", "pbe"),
 "Smeech": ("Avoir 8 traits non uniques actifs en même temps.", 9, "Au niveau 9, ajoute des unités à 2 traits (Jax, Lucian, Swain…) pour atteindre 8 traits.", "pbe"),
 "Sona": ("Inspirer 15 fois des unités Collab en combat contre un joueur.", 10, "Réservé aux parties longues au niveau 10.", "pbe"),
 "Aphelios": ("Avoir Alune ou Yone 2★.", None, "La vidéo de Riot montrait une autre quête (arc courbe sur Heartsteel) : à revérifier au patch.", "pbe"),
 "Gwen": ("Les fans d'Ionic Spark applaudissent 250 fois.", None, "Garde Ionic Spark actif tôt (Elise, Yunara, Annie, Lux).", "pbe"),
 "Janna": ("Gagner 25 or d'intérêts avec Xayah sur le plateau.", None, "Pose Xayah dès que possible et garde 50 or.", "pbe"),
 "Akali (K/DA)": ("12 niveaux d'étoiles K/DA uniques, tant qu'Akali True Damage est verrouillée.", None, "Les deux Akali s'excluent : débloquer l'une ferme l'autre.", "pbe"),
 "Lee Sin": ("Infliger 40 dégâts aux joueurs avec Xayah sur le plateau.", None, "Gagne des combats avec Xayah posée.", "pbe"),
 "Mordekaiser": ("10 niveaux d'étoiles Pentakill uniques.", None, "tftcoach indique 11 : vérifie en jeu. Un emblème Pentakill aide.", "pbe"),
 "Pyke": ("Finir un combat avec 85 or ou plus.", 7, "Économise dès le stage 3 ; un augment d'économie aide.", "pbe"),
 "Taliyah": ("Commencer un combat avec une unité de chaque coût (1 à 5) sur des cases Beach Pop.", None, "Garde une 5-coûts sur le banc et fais-le sur un round PvE.", "pbe"),
 "Teemo": ("Accumuler 900 Hype (Hyperpop).", None, "Hyperpop actif toute la partie, unités 2★ et éliminations.", "pbe"),
 "Akali (True Damage)": ("Accumuler 350 Bling, tant qu'Akali K/DA est verrouillée.", None, "Série de victoires (face A) ou de défaites (face B).", "pbe"),
 "Vladimir": ("Une seule unité dans tes deux premières rangées.", 8, "Faisable sur un round PvE : un tank devant, le reste derrière.", "pbe"),
 "Alistar": ("Donner une Cotte de mailles (Chain Vest) à un mage ou un tireur.", 7, "Faisable sur un round PvE puis récupère l'objet.", "pbe"),
 "Alune": ("Poser 4 unités Heartsteel ou Prodigy différentes.", 7, "Kayn, Sett, Ezreal, Neeko, Lux, Ekko, K'Sante…", "pbe"),
 "Jinx": ("3 objets sur une même unité Ionic Spark ou Hitmaker.", 7, "Yunara, Lucian ou Tristana portent les objets en attendant.", "pbe"),
 "Kayle": ("Poser 4 unités Pentakill ou Swiftstriker différentes.", 7, "Gnar, Olaf, Karthus, Viego, Yunara, Ziggs, Jax…", "pbe"),
 "Thresh": ("Cumuler 275 secondes de captivation Classical.", None, "Garde Classical actif longtemps (Katarina, Nasus, Samira, Jhin).", "pbe"),
 "Vayne": ("Rock actif pendant 3 combats.", 7, "Olaf, Varus, Camille, Swain en début de partie.", "pbe"),
 "Wukong": ("Tes unités infligent 25 000 dégâts avec Xayah sur le plateau.", None, "Pose Xayah dès le stage 3.", "pbe"),
 "Yasuo": ("6 niveaux d'étoiles sur des unités True Damage ou Slayer différentes.", 7, "Kennen, Qiyana, Ekko, Senna, Katarina, Kayn…", "pbe"),
 "Zac": ("Poser 5 unités Beach Pop ou Juggernaut différentes.", 7, "Taric, Zoe, Renekton, Annie, Braum, Ekko…", "pbe"),
 "Evelynn": ("Poser 3 unités K/DA ou Renegade différentes.", None, "Faisable dès les rounds PvE du stage 1.", "pbe"),
 "Tibbers": ("Avoir Annie 2★ avec un objet.", None, "Simple : Annie 2★ + n'importe quel objet.", "pbe"),
 "Galio": ("Poser plusieurs Bodyguard, Juggernaut ou Frontman (seuil non publié).", None, "Statut contesté : tftsense le dit débloqué d'office.", "contesté"),
 "Syndra": ("Assez de niveaux d'étoiles uniques Beach Pop ou Choreographer (seuil non publié).", None, "Statut contesté : tftsense le dit débloqué d'office.", "contesté"),
 "Nasus": ("Un champion Classical avec des objets (seuil non publié).", None, "Statut contesté : tftsense le dit débloqué d'office.", "contesté"),
 "Renata Glasc": ("Un champion Classical ou Choreographer avec des objets (seuil non publié).", None, "Statut contesté : tftsense la dit débloquée d'office.", "contesté"),
 "Ashe": ("2 objets sur une même unité Beach Pop.", None, "Taric ou Zoe portent les objets.", "pbe"),
 "Lulu": ("Les unités Hyperpop lancent 10 sorts pendant qu'Hyperpop est actif.", None, "Ziggs + Kobuko suffisent.", "pbe"),
 "Samira": ("2 objets sur une même unité Classical, Renegade ou Trickshot.", None, "Faisable au stage 1 (Gnar ou Katarina).", "pbe"),
 "Seraphine": ("Actualiser la boutique 4 fois avant le carrousel du stage 2.", None, "Coûte 8 or : à faire seulement si tu joues reroll.", "pbe"),
 "Tristana": ("5 éliminations pendant qu'Hyperpop est actif.", None, "Ziggs + Kobuko tôt.", "pbe"),
 "Kobuko": ("Avoir Ziggs 2★ avec un objet.", None, "Simple : Ziggs 2★ + un objet.", "pbe"),
}

# type, paliers, effet court (paraphrasé)
TRAITS = """
Beach Pop|origin|3,5,7|Instruments posés sur le plateau : alliés adjacents renforcés et soignés ; vitesse d'attaque et mana pour les membres.
Classical|origin|2,4,6|Les membres captivent des ennemis et gagnent de l'amplification de dégâts par ennemi captivé.
EDM|origin|2|Jax + Vi ensemble : sorts améliorés.
Gu Feng|origin|2,3,4|Statistiques selon le niveau du joueur ; à 4, choix d'un parchemin (dont une voie risquée vers le niveau 11).
Heartsteel|origin|1,3,5,7|Chaque membre donne un bonus d'équipe ; choix d'un « Bias » à 3 et 5.
Hyperpop|origin|2,3,4,5|PV et vitesse d'attaque ; la Hype monte après chaque combat et débloque des récompenses.
Illbeats|origin|2,3,4|Table de mixage : répartis les décibels entre statistiques ; le reste de l'équipe en profite en partie.
Ionic Spark|origin|3,5,7,10|PV pour les membres ; les fans envoient des cadeaux (soins, statistiques, récompenses).
Jazz|origin|2,3,4|Toute l'équipe gagne PV et amplification de dégâts par trait actif (traits uniques exclus).
K/DA|origin|3,5,7,10,13,15|Paliers en étoiles cumulées, pas en unités. Chansons qui renforcent les membres ; à 21 (PBE) ils deviennent 4★.
Pentakill|origin|3,5,7|AD et AP ; les premiers ennemis sous un seuil de PV sont exécutés et reviennent en goules alliées.
R&B|origin|1,2|1 : l'équipe subit moins de dégâts de sorts. 2 : Mel et Rell liés, Rell encaisse une partie des dégâts de Mel.
Rock|origin|3,4,5,7|Invoque une Idole infernale qui grandit avec les unités Rock ; soins et explosions aux paliers hauts.
True Damage|origin|3,5|Bling gagné en victoire (face A) ou en défaite (face B) ; encaisse ou fais grossir régulièrement.
Arcanist|class|2,4,6|AP pour l'équipe, davantage pour les Arcanistes.
Bodyguard|class|2,4,6|Armure et RM pour l'équipe tant qu'un Bodyguard vit, beaucoup plus pour eux.
Choreographer|class|2,3,4,5|Bouclier pour les deux premières rangées, amplification de dégâts pour l'arrière.
Encore|class|2,4|Les sorts à projectile tirent une copie plus faible.
Frontman|class|2,4,6|+100 PV d'équipe ; % de PV en plus pour les Frontmen après leur premier sort.
Hitmaker|class|2,4|AD ; les plus équipés deviennent « Big Shots » avec plus d'AD.
Juggernaut|class|2,4,6|Résistance aux dégâts qui augmente quand les PV baissent.
Manager|class|2,3,4|Case « Spotlight » qui renforce l'allié placé dessus ; mana à 3, or à 4.
Prodigy|class|2,3,4,5|Régénération de mana d'équipe ; à 5, soins sur l'allié le plus faible.
Renegade|class|2,3,4,5|Précision, chances et dégâts critiques ; résistance à 5.
Slayer|class|2,4,6|Vitesse d'attaque et omnivampirisme qui montent quand les PV baissent.
Swiftstriker|class|2,3,4,5|+10 % de vitesse d'attaque d'équipe ; les Swiftstrikers en cumulent davantage.
Trickshot|class|2,3,4|Attaques et sorts rebondissent sur un autre ennemi.
8-Bit|unique|1|Miss Fortune : les dégâts d'équipe font un score ; battre un record donne un prix.
Boy Band|unique|1|Rakan arrive avec des clones à placer qui copient ses objets.
Composer|unique|1|Instruments mystiques dans la boutique : AP d'équipe ; les 5 + dégâts débloquent Baron.
Country|unique|1|Alistar gagne de la résistance s'il a assez de PV bonus.
Disco|unique|1|Régénération d'équipe ; après assez de sorts, vitesse d'attaque d'équipe.
Emo|unique|1|Amumu gagne armure et RM si aucun allié adjacent au début du combat.
Goth|unique|1|Zeri vole de l'AD au premier ennemi touché.
Indie|unique|1|Seraphine gagne des fans qui donnent des champions ; évolue en Rising Star puis Superstar avec tes 3★.
Mariachi|unique|1|Nidalee alterne forme humaine et couguar.
One Monster Band|unique|1|Baron : 2 places, imparable, vole des statistiques aux ennemis.
Producer|unique|1|Sona rejoint le groupe de ton choix et en prend le trait.
Record Mogul|unique|1|Dr. Mundo : contrats qui amplifient les dégâts d'une unité ; ses éliminations lui donnent des PV.
Synthwave|unique|1|Garen : bouclier à bas PV selon les soins et boucliers reçus.
Tango|unique|1|Twisted Fate : partenaire renforcé ; cartes qui rapportent or, champions ou objets si tu as actualisé.
Beat Master|unique|1|Rell : à 50 % de PV, monte sur sa monture et se soigne.
Freestyle|unique|1|Akali True Damage : or (face A) ou PV joueur (face B).
Hype Man|unique|1|Teemo : Hype supplémentaire selon les dégâts des Hyperpop.
Melodic Heart|unique|1|Gwen intouchable 12 s dans sa brume ; alliés dans la brume plus résistants.
Windblessed|unique|1|Janna : tornade qui projette les ennemis au début du combat.
Collab|unique|3,5|Unités « inspirées » après 8 dégâts infligés/subis ; copies d'unités Collab gagnées.
"""

def slug(s):
    return "".join(c for c in s.lower().replace(" ", "-").replace("&", "and") if c.isalnum() or c == "-").replace("--", "-")

champions = []
for line in UNITS.strip().splitlines():
    cost, name, traits, pos = line.split("|")
    u = U.get(name)
    champions.append({
        "id": slug(name), "name": name, "cost": int(cost), "traits": traits.split(","), "pos": pos,
        "unlock": None if not u else {"cond": u[0], "level": u[1], "tip": u[2], "status": u[3]},
    })
assert len(champions) == 94, len(champions)
missing = set(U) - {c["name"] for c in champions}
assert not missing, missing

traits = []
for line in TRAITS.strip().splitlines():
    name, kind, bp, desc = line.split("|")
    members = [c["id"] for c in champions if name in c["traits"]]
    traits.append({"id": slug(name), "name": name, "type": kind, "breakpoints": [int(x) for x in bp.split(",")], "desc": desc, "units": members})

(ROOT / "data/champions.json").write_text(json.dumps(champions, ensure_ascii=False, indent=1))
(ROOT / "data/traits.json").write_text(json.dumps(traits, ensure_ascii=False, indent=1))
print(len(champions), "champions,", sum(1 for c in champions if c["unlock"]), "à débloquer,", len(traits), "traits")
