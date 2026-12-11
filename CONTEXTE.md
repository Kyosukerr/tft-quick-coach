# Passation — TFT Quick Coach

## État de reprise — 11/12/2026, Claude Code (Opus 5.5) : onglet « Fin » de l'antisèche

- **Pourquoi** : Jérémy est monté Platine III. Il veut transformer ses 2e et 3e places en 1res.
- **Fait** :
  - `fiche.js` : nouvel onglet « Fin » (`tabFin`) avec 4 blocs :
    - niveau 9 ou roll au 8 selon les PV (≤ 35, 36-65, > 65, mêmes seuils que le moteur au stage 5) ;
    - top 1 ou top 4 ;
    - placement des 3 derniers (Zephyr, assassins, finale à 2) ;
    - plateau final.
  - L'onglet « PV · Roll » est renommé « PV » pour que les 6 onglets tiennent sur une ligne.
  - Sources : guides Mobalytics de montée de niveau, tft.ninja et tftschool (placement), Dignitas (plateau final), r/CompetitiveTFT. Aucune source propre au Set 19.
  - Bêta-test par un agent joueur Platine. Corrigé : seuils de PV alignés sur le moteur, Plan B qui reste au 8, top 3 et finale avec peu de PV, Zephyr (case en face du porteur), « 5-1 ou 5-2 » qui se coupait à la ligne.
  - `sw.js` passe en tqc-v20.

## État de reprise — 07/12/2026, Claude Code (Opus 5.5) : Plan A/B du 2-1 et antisèche

- **Pourquoi** : Jérémy est redescendu en Gold III. Il perd trop de PV en stage 2-3 parce qu'il ne sait pas choisir entre éco, roll et niveau. Recherche faite : 17 vidéos YouTube lues via leurs sous-titres et une quinzaine de guides web. Guide complet et antisèche publiés en Artifacts (claude.ai/artifact/1rzBeksX8JgVJQMw5rSXoS et claude.ai/artifact/1DumRyEJPTgSV77qTpHzzA).
- **Fait** :
  - `engine.js` :
    - `PLAN_CHECKS`, `planVerdict` (2-3 oui → A, 1 → attendre, 0 → B), `planPath` (B : 3, 4, 6, 7, 8…) et `planEco`, qui donne l'action de chaque stage selon le plan.
    - Le sauvetage par PV passe devant le plan, sauf au 3-2 du plan B.
    - Plan B : pas de fast 9 (`scoreComps`), composants gardés tant que les PV sont au-dessus de 65, niveau 8 et top 4 au stage 5.
    - PV < 35 au 4-1 : on reste au 7, puis on remonte au 8 au 4-2.
    - Sans compo mais avec un plan, le style reste fast 8 après le 4-2.
  - `guide.js` :
    - Carte « Le choix du 2-1 » : 3 cases puis Valider. Elle est redemandée au 2-5 si on a fait Suivant sans choisir.
    - Pastille du plan, avec changement possible jusqu'au 3-2.
    - Choisir une compo reroll efface le plan.
  - `js/fiche.js` : nouvelle route `#/fiche`, l'antisèche en 5 onglets (2-1, Plan A, Plan B, PV · Roll, Objets). On l'ouvre avec le bouton 📋 en haut du guide.
  - `store.js` : `plan`, `planChecks`. `sw.js` : tqc-v19 (+ fiche.js).
- **Tests** : `npm test` 65/65. Bêta-test par deux agents (joueur Gold, coach Master) ; tous les points bloquants et importants sont corrigés.
- **Limites** :
  - Les seuils de PV suivent les boutons < 35 / 35-65 / > 65 (pas de seuil à 50).
  - Les chiffres de dégâts viennent du Set 18 (Riot n'a pas publié ceux du Set 19).

## État de reprise — 04/12/2026 (soir), Claude Code (Opus 5.5) : corrections après bêta-test

- **Retour de Jérémy** (test sans partie) : un seul objet proposé avec 10 composants ; K/DA Kai'Sa (C) en tête au 4-1 avec un stock AD. Il demande que chaque mise à jour soit testée par des agents « bêta-testeurs joueurs TFT » avant le déploiement.
- **Bêta-test** : un agent Bronze/Argent (clarté sur iPad) et un agent Platine/Diamant (justesse), 3 tours. Le harnais `render_guide.mjs` (scratchpad) accepte `CASES` et `OUT`. Chrome sans fenêtre rend en 500 px de large même avec `--window-size=390`.
- **Moteur** :
  - Classement : `TIER_SCORE` (S 4, A 2,5, B 1) et poids des composants réduit au-delà de 4 ; options proches de la meilleure, pas de rang C (sauf en tête) ; reroll infaisable dès `rollFrom + 0.4` sans ses unités.
  - Compo non choisie : rythme fast 8 standard jusqu'au 4-1.
  - Objets : `slamAll` (toutes les recettes du stock), `TANK_ITEMS` et `itemDir` (direction tirée des tags de l'objet, carries seulement) ; objets en plus filtrés selon la direction de la compo ; composant réservé quand un déblocage le demande (Cotte → Alistar) ; « Garde ton composant » avec un seul composant.
  - Roll : `ROLL_CAP1` / `ROLL_CAP2` (coût max à chercher et à viser en 2★ selon le niveau) ; stabiliser au stage 3 = 2★ à 1-3 or ; cibles 3★ en tête pour les reroll.
  - PV : ROLL TOUT sans jamais monter au 9 ; ROLL AU 8 quand le parcours veut le 9 avec PV ≤ 65 hors victoires ; reroll à PV bas (STABILISE avant son roll, ROLL TOUT après) ; série de défaites à PV hauts = ÉCO (sauf 3-2) ; règles aussi quand le niveau est saisi.
  - Contesté : pas de pivot qui repose sur le carry pris (vendu, pas gardé), rang C en dernier recours.
  - K/DA 2-1 : « ACTUALISE ×4 » pour Seraphine.
- **Connu, non corrigé** :
  - Avec un stock AD en 4-5 à PV bas, la seule option peut être Foxtrot Ahri (AP), car Jhin Flex est écarté (Thresh à débloquer).
  - Les cibles 3★ de K/DA en rattrapage passent en 2★.
  - Mel en 3-5 à PV moyens : « garde 20 or » face à l'économie de 85 or pour Pyke.
- Service Worker `tqc-v18`. `npm test` 61/61.

## État de reprise — 04/12/2026 (suite), Claude Code (Opus 5.5) : PV en une touche, objets sans compo

- **Retour de Jérémy** : ce qui le bloque, c'est l'avant-compo : quand monter, rouler ou économiser, peur de fabriquer ses objets, arrivée niveau 8 avec peu de PV.
- **PV** (carte « Maintenant », à partir du 3-2 : < 35 / 35-65 / > 65) → `rescue` dans `guide()` :
  - 3-2/3-5 sous 65 PV sans série de victoires : niveau + roll ;
  - 4-1 sous 35 : ROLL AU 7 ;
  - 4-2+ sous 35 : ROLL TOUT ;
  - fast 9 sous 65 en 4-x : ROLL AU 8.
  Compos fast seulement, sauf ROLL TOUT.
- **Objets sans compo** : `slamPlan(components)`. Un objet de tank ou de porteur va partout ; un objet de dégâts donne la direction (AP/AD) et les compos. Sans composants saisis : règle générale + lien « Mes composants ».
- **Mode « Je ne sais pas encore »** (`g.undecided`) : guide sans compo, unités utiles à plusieurs compos, choix proposé au 4-1.
- Service Worker `tqc-v16`. `npm test` 59/59.

## État de reprise — 04/12/2026, Claude Code (Opus 5.5) : Guide « coup d'œil »

- **Retour de Jérémy** (Gold IV, fait le yoyo) : il n'utilise pas l'app en partie, faute de temps pour la regarder.
- **Écran** : une carte « Maintenant » (action en très gros : NIVEAU 6, NIVEAU 8 + ROLL, ÉCO…, 3-4 portraits à chercher, objet à fabriquer, déblocage). Tout le reste est replié dans « Détails » (rythme, plateau, objets, conseil, Ce round, Affiner). Bouton « Suivant » collant en bas. Service Worker `tqc-v15`.
- **Moteur** : hors roll, les achats mettent en premier les unités nouvelles du plateau du niveau actuel.

## État de reprise — 03/12/2026 (suite), Claude Code (Opus 5.5) : Guide = fiche compo qui avance

- **Retour de Jérémy** : en classé (Bronze I → Argent III), il n'a pas utilisé le guide. Il suit les fiches TFT Academy : plateaux par niveau, rythme de niveaux, objets. Il a choisi l'option « recentrer l'app sur la fiche compo ».
- **Écran** (`js/guide.js`) :
  - Sans compo : liste « Quelle compo tu joues ? » (3 conseillées, puis toutes par rang).
  - Avec compo : rythme de niveaux (9 stages, ROLL marqué, touche = aller au stage), « Ce round » (niveau/or, achats, objet à fabriquer, déblocage), plateau du niveau actuel avec onglets Early/Niv. 4…9 et « Nouveau à ce niveau », objets par rôle, conseil du stage, Affiner (facultatif), contesté/Suivant.
- **Moteur** : `LEVEL_PATH` et `rollStage` par style (fast 8 : 4/5/6/7/7/8/8/8/9). Le guide suit ce parcours quand le niveau n'est pas saisi. Le champ de données facultatif `levels` (niveau → plateau du guide) est prioritaire dans `boardAtLevel` (`given: true`) ; il est rempli pour Swiftstriker Mel (niveaux 4 à 7). Les déblocages « avant le carrousel du stage N » sont masqués à partir du N-4.
- **Données** : 19.1-2026-12-03b. Service Worker `tqc-v14`. `npm test` 57/57.
- **À faire** : remplir `levels` pour les autres compos à partir des fiches TFT Academy.

## État de reprise — 03/12/2026, Claude Code (Opus 5.5) : Guide sans saisie

- **Retour de Jérémy** : les unités recommandées étaient dures à trouver, le guide forçait une compo et demandait trop de saisie. Jérémy se fiait au plateau final.
- **Moteur** : `guide()` garde 3 compos ouvertes jusqu'au 4-1 (`choose` à partir du 4-1). Nouveau champ `shop` (`shopList`) : unités des compos ouvertes, filtrées par le coût du niveau suivant. Les unités communes passent en premier, puis carry et tank. Cibles ★★/★★★.
- **Écran** (`js/guide.js`), dans l'ordre : compos ouvertes (une touche = je joue), « En boutique, prends si tu vois » (par coût, ⇄ = plusieurs compos), Or et objets, plateau du niveau actuel, puis « Affiner (facultatif) » repliable (composants, augment, PV, résultat). Plus de cases à cocher ni de boutons « fait ». Service Worker `tqc-v12`.
- **Tests** : `npm test` 56/56. Captures statiques 390 px vérifiées. Pas de test dans un navigateur réel.

## État de reprise — 02/12/2026 (soir), Claude Code (Opus 5.5) : écran Guide et portraits du Set 19

- **Retour utilisateur** : l'écran Partie (4 outils) ne guide pas, trop de saisie, conseils vagues, aucune aide quand on est contesté ; portraits pas ceux du Set 19.
- **Portraits** : `tools/set19_portraits.py` remplace les 94 `assets/champions/*.png` par les images du Set 19 de tft.ninja (WebP converti en PNG avec `sips`). CommunityDragon n'a toujours pas le Set 19 (latest et PBE au Set 18).
- **Moteur** : `guide(input)` (par stage : questions `ask`, 2 à 6 actions : compo, or/niveau, achats, recette, déblocage proche, série) et `swapPlan(fromId, input)` (garder, vendre, acheter dans l'ordre, carry/tank à prendre en montant, objets à redonner, quand, déblocages ; sinon rester et stabiliser). 4 nouveaux tests : `npm test` 55/55.
- **Écran** : `js/guide.js` est le nouvel écran `#/play` (stage ◂ ▸, Gagné/Perdu, PV, composants, augment, liste « À faire maintenant » cochable, bouton « On me prend mes unités », Suivant). L'ancien écran est sur `#/outils`. Fenêtres compo, augments et plateau réutilisées depuis `play.js` (`partSheet` exporté). Champ `gdone` ajouté à la partie. Service Worker `tqc-v10` (+ `js/guide.js`).
- **Non vérifié dans le navigateur** : le serveur local a été refusé par le mode auto. Rendu vérifié dans Node (5 situations, aucune valeur manquante) et captures statiques à 390 px. Clics, fenêtres, navigation `#/outils` et `tests/ui_smoke.mjs` restent à tester.


## État de reprise — 02/12/2026 (suite), Claude Code (Opus 5.5) : rangs du classement TFT Academy du 2/12

- **Source** : https://tftacademy.com/tierlist/comps/set19, mise à jour le 2/12 mais encore libellée « Patch 18.7 » (le 19.1 n'est pas confirmé). Le classement ne montre que des icônes ; 4 fiches lues (Foxtrot Ahri, Goth Baddie, Beach Beats identiques à nos données ; AD Juggs (Vayne) nouvelle).
- **`comps.json`** : seul `tier` change. S : Goth Baddie, Foxtrot Ahri. A : Jhin Flex, Ionic Spazz, Vlad Romance (variante « Goth Vladdies »), Hyperpop, K/DA, Beach Beats, PentaKayle. B : Backstage Access, Draven Viego, Sad Sax, Slayer Viego, Malzahar, Rock Idol (variante d'AD Juggs), Ionic Spark, Gu Feng (groupe augments héros). C : Samira Qiyana, et AP Juggs, R&B Arcanist, K/DA Kai'Sa (absentes du classement, note dans `avoid`).
- **Pas fait** : nouvelles compos (A : AD Juggs (Vayne) ; B : renata-guards, lucian-ez, heartsteel, firestarter ; C et augments héros). Ionic Spark a Gwen pour icône alors que notre porteuse est Jinx : à vérifier.
- `dataVersion` 19.1-2026-12-02b, `dataStatus` toujours « PBE ». `npm test` 51/51.


## État de reprise — 02/12/2026, Claude Code (Opus 5.5) : contrôle avec les notes du patch 19.1

- **Notes Riot 19.1** (1/12, lancement du Set 19) : aucun changement de champion, de trait ni de condition de déblocage. Seulement objets, augments et systèmes (XP 7→8 : 56 → 60, carrousels, rencontres).
- **Augments** : `augments.json` avait déjà les valeurs finales (Advanced Loan 24, Bonus Gifts 35 %, etc.).
- **Objets** : 6 descriptions mises à jour (`ITEM_DESC_19_1` dans `tools/build_assets.py`, appliqué aussi à `items.json` sans reconstruction).
- **Données** : `dataVersion` 19.1-2026-12-02 ; `dataStatus` reste « PBE » (classement des compos encore issu du PBE) ; `launchCheck` partielle. `npm test` 51/51.


## État de reprise — 01/12/2026, Claude Code (Opus 5.5) : conseils de la vidéo Un33D

- **Source** : vidéo Un33D « 10 compos pour bien démarrer le Set 19 » (30/11, fin du PBE, basée sur TFT Academy), analysée depuis les sous-titres automatiques (noms déformés, corrigés à la main).
- **`comps.json`** : conseils ajoutés à `tips` / `avoid` de 9 compos (kda-reroll, hyperpop-reroll, draven-viego, malzahar-prodigy, ionic-spazz, beach-rock, jhin-flex, backstage-access, goth-baddie).
  - Backstage Access : `carry` = Aurora, `carry2` = Mel (Blue Buff, Archangel's : objets repris de R&B Arcanist, non précisés par la vidéo). Locke reste sur le plateau sans objets. Placement : Locke A3/A5, Alistar A2/A6.
  - `flex` : Vayne (Draven Viego), Ahri (Malzahar Prodigy).
- **Données** : `dataVersion` 19.1-pbe-2026-12-01, source et historique dans `meta.json`, manifeste régénéré. `npm test` 51/51 ; `tests/ui_smoke.mjs` non relancé.
- **À revoir au live du 2/12** : Locke faible (risque de patch), Thresh (risque de nerf), déblocage de Twitch (9 traits au niveau 9, absent des données).


## État de reprise — 29/11/2026 (nuit, suite 2), Claude Code (Opus 5.5) : catalogue complet des augments

- **Ticket** : impossible de trouver « Dig on This » pour choisir une compo d'après le premier augment. Cause : `augments.json` ne contenait que les 63 augments cités par les guides.
- **Données** : `tools/set19_augments.py` (appelé par `build_assets.py`) ajoute tout le Set 19 PBE : 353 augments (tftraits.com pour liste, rang, rounds, catégorie, icône ; blitz.gg pour texte et trait lié). Champs ajoutés : `tier`, `tierFr`, `rounds`, `cats`, `trait` (nom de `traits.json`), `hero` (id de champion, 7 augments héros), `champions` donnés, `pbe` (texte PBE). Confiance « texte PBE » pour les profils déduits ; les 63 profils relus à la main sont gardés. Cache des pages dans `tools/.cache/`.
- **Corrigé en route** : « Advanced Loan » / « Advanced Loan+ » (et Booster Pack, Champ Delivery, Heroic Grab Bag, Spreading Roots) avaient le même id : la variante + était inaccessible. Ids désormais avec « plus ».
- **Moteur** : `searchAugments` (nom anglais ou français, trait, héros, mot-clé ; sans accents). `fitFor` : augment héros → compos qui jouent ce champion (+6 si cœur, +3 si plateau, −4 sinon) ; trait gradué selon le nombre d'unités. `augmentInfo` renvoie `traitPool`.
- **UI** : Plus › Augments : filtres Trait / Héros, badges trait ou héros, rang et rounds sur la fiche. Coach : « Mon augment » devient une recherche (sans recherche : augments de trait et de héros). Partie › Augments : « Compos pour X » sous la comparaison, un toucher pour jouer la compo.
- **Tests** : `npm test` 49/49 (catalogue complet, recherche, Dig on This → compos Jazz, augments héros). Exemple d'effet inconnu : « Counting Stars » (au lieu de Light Up the Sky, qui a maintenant son texte). `tests/ui_smoke.mjs` mis à jour mais **non relancé** dans cette session.
- **Plusieurs augments (même session)** : la partie garde `augments` (jusqu'à 3, ordre de prise) au lieu d'`augment` ; migration automatique de l'ancien champ (`store.js`). `scoreComps` additionne les augments ; l'emblème du trait donné compte pour une unité. `augmentPlan(c, noms)` : palier du trait, porteur de l'emblème (unité hors trait, le moins d'objets prévus), unités données (plateau final ou transition), objets donnés (porteur prévu), héros. Carte « Avec tes augments » dans Flex (nouveau sélecteur d'augments), Coach › Transition et fiche compo. Partie › Augments : section « Pris » + « Je prends » sur chaque choix comparé → compos, carte du plan et lien plateau / objets ; les augments pris figurent dans la ligne d'hypothèses et comptent dans la comparaison des suivants. Exemple : Dig on This + Management Track → Goth Baddie (Jazz 3, Manager 3 avec l'emblème sur Bard, Warmog's sur Dr. Mundo). `npm test` 51/51.
- Service Worker `tqc-v9`.


## État de reprise — 29/11/2026 (nuit), Claude Code (Opus 5.5) : retest du mode « En partie »

- **P0 (audit)** : avec Ionic Spazz, 4-2, plateau faible et 0 or, « Contesté » proposait un pivot à 10 or (`bestPivot` tolérait or + 10).
  - Désormais le coût minimal ne dépasse jamais l'or connu : sinon `best = null` et `later = { pivot, missing }`. L'écran affiche « Stabilise ce round », la décision faisable, puis « Pour plus tard : X · il manque N or » avec « Voir » seulement (pas de « Jouer ce pivot »).
  - Or inconnu : pivot donné avec `condition`.
- **P1** : bande permanente des 8 composants au-dessus des raccourcis (`partCpad`). Toucher un composant depuis n'importe quel raccourci ouvre « Faire un objet » avec ce composant : la recette s'obtient en 2 touches depuis l'écran Partie. Le résultat n'a plus sa propre grille. Espacements resserrés, carte de résultat à 292 px : tout tient au-dessus de la barre (raccourcis à 764 px, barre à 778 px).
- **Tests** :
  - `npm test` 45/45 (nouveau : 0 or → aucun pivot, invariant budget sur toutes les compos et 5 niveaux d'or, or inconnu → condition).
  - `tests/ui_smoke.mjs` 86/86 (nouveaux : « Stabilise ce round » sans bouton Jouer, et Arc + Baguette depuis « Je roll » en 2 touches sans défilement).
- Service Worker `tqc-v8`.


## État de reprise — 29/11/2026 (tard), Claude Code (Opus 5.5) : mode « En partie » (P0 + P1 du brief d'optimisation)

- **Nouvel écran par défaut `#/play`** (`js/play.js`, onglet « Partie » ; le Coach reste accessible via « Coach complet »).
  - Sur le premier écran à 390 × 844 : compo active (ou suggérée), plateau ▦, ↶ annuler ; bande des stages + stage suivant ; PV bas / moyen / haut, plateau faible / stable / fort, or 0 / 10 / 20 / 30 / 50 / 70+ ; ligne d'hypothèses (et badge hors ligne) ; carte de résultat de hauteur fixe ; quatre raccourcis.
  - Les quatre raccourcis : Je roll, Faire un objet, Contesté, Monter / éco. « Détails » est sous les raccourcis.
- **Moteur** (`js/engine.js`) :
  - `rollPlan` : 3 cibles max dans l'ordre carry, tank, 2e carry ; 1re copie ou amélioration ; « fait » en un toucher ; remplaçant si carry ou tank verrouillé ; règle d'arrêt or / plateau ; conditions si données inconnues ; repli à 0 or.
  - `craftAdvice` / `recipeOf` : recette, y compris composants identiques ; porteur maintenant et destinataire final ; profil si pas de compo ; fabriquer maintenant ou attendre ; stock consulté sans être consommé.
  - `bestPivot` : faisable au stage (or, déblocages clés, reroll tardif), sinon transition intermédiaire ou stabiliser.
  - `placementAdvice` : 3 menaces, au plus 2 déplacements ; règle générale signalée.
- **Saisie réversible** : `store.pushUndo` / `undo` (20 niveaux). Jouer un pivot ou choisir une compo s'annule. Nouvelle partie = tout effacer sauf favoris.
- **Stage suivant** : garde compo et objets ; PV et or marqués « à vérifier ».
- **Feuilles** : compo (favorites, suggérées, toutes), augments (recherche anglais / français / mots-clés, comparateur PRENDS + raison + compromis + « PBE · effet incertain »), quêtes bloquantes (prochaine action, niveau, remplaçant, accès direct au plateau de quête Smeech, cocher = recalcul), plateau + placement.
- **Flex** : « Mes favorites » (jouable / cible, ouverture, premier porteur, alternative si la partie favorise une autre ligne).
- **Rendu partiel** par sections `data-part` (pas de fondu ni de déplacement des boutons).
- **Chronomètre intégré** (Plus › Données › Mesure : médiane et 95e centile par type, ouverture à froid à part).
- **Données** : `augments.json` a les noms français officiels (62/63, CommunityDragon fr_fr, `tools/augment_fr.py`) et des termes de recherche. Les outils de données régénèrent le manifeste automatiquement. Service Worker `tqc-v7` (+ `js/play.js`). `start_url` vers `#/play`.
- **Tests** :
  - `npm test` 44/44 (dont scénarios Partie 1 à 6 et placement).
  - `tests/ui_smoke.mjs` 84/84, dont les parcours 1 à 7 avec nombre de touches, carte et raccourcis sans défilement, raccourcis immobiles après saisie, annulation, pivot voir / jouer / annuler, recherche augments FR, placement, stage suivant, favorites, et en mode avion les 4 raccourcis, les portraits et le statut hors ligne.
  - Corrigé en route : une vérification de test toujours vraie (`|| true`), qui cachait l'absence de statut hors ligne sur l'écran Partie.
- **Non fait / non vérifiable ici** : mesure sur téléphone réel (parcours 8, à faire avec le chronomètre intégré) ; données live du 2/12 ; placement selon les portées réelles des unités (volontairement limité à des règles générales).


## État de reprise — 29/11/2026 (fin), Claude Code (Opus 5.5) : publication cohérente des données

- **Retest externe** : les P0 et le reste de l'audit tiennent en ligne. Seul ticket restant : un `meta.json` nouveau avec les 5 autres fichiers anciens était accepté et enregistré comme jeu valide.
- **Correctif** :
  - `data/manifest.json` (`tools/make_manifest.py`, `npm run manifest`) donne `dataVersion` et le SHA-256 des 6 fichiers.
  - `fetchParts` (`js/app.js`) refuse le jeu si une empreinte diffère ou si `meta.dataVersion` ≠ manifeste ; repli sur l'instantané (« Secours »). L'instantané n'est écrit qu'après validation complète.
  - Le Service Worker (`tqc-v6`) met aussi le manifeste en cache.
  - Mise à jour de l'appli : `register(..., { updateViaCache: "none" })` + `reg.update()`, et rechargement automatique une fois au `controllerchange` avec le toast « Appli mise à jour ». Corrige l'ancienne interface vue au premier lancement.
- **Tests** :
  - `npm test` 37/37 (dont manifeste à jour).
  - `tests/ui_smoke.mjs` 58/58. Ajouts : meta nouveau + manifeste ancien → refusé ; meta + manifeste nouveaux + fichiers anciens → refusé ; publication cohérente → acceptée et enregistrée.
- **Procédure de publication** : modifier `data/`, puis `npm run manifest`, puis `npm test`, puis commit et push des 7 fichiers ensemble.
- **Toujours à mesurer** : PWA installée sur téléphone, temps de lecture en partie, client live du 2/12.


## État de reprise — 29/11/2026 (nuit, suite), Claude Code (Opus 5.5) : audit P2 livré

- **Augments** :
  - `tools/augment_profiles.py`, appelé par `build_assets.py`, ajoute à chaque augment `kind`, `gains[]`, `components`, `items`, `transforms`, `conditions` et `confidence` (« texte du jeu » ou « inconnu »). Profils relus à la main depuis le texte du jeu.
  - `augmentProfile` lit ces champs (fini les mots-clés) : Pandora's Bench = transformation du banc + or.
  - `compareAugments(names, input)` compare jusqu'à 3 augments par rapport à une même référence (compo choisie, sinon meilleure compo jouable).
  - UI : boutons ⊕ dans le catalogue, carte « Comparer mes choix » (PRENDS / OPTION / INCONNU, avantages et inconvénients), fiche « Ce qu'il fait ».
- **Navigation** :
  - Retour interne (`view.returnTo`, sinon parent : comp → Compos, aug → Plus, pivot → Coach).
  - Position de défilement restaurée (`view.scroll`) ; filtres (`store.ui`) et recherche (`view.augQuery`) conservés.
- **Accessibilité** :
  - `--dim` passe à `#8a91ad` (5,04:1 sur `--card2`).
  - Commandes fréquentes ≥ 44 px ; Diamond en 4 colonnes ; `:focus-visible`.
  - `a11y()` pose `aria-pressed`, et `role="checkbox"` + `aria-checked` sur les cases Unlock ; libellés des portraits avec le nombre d'étoiles.
  - Le focus clavier est conservé après une mise à jour.
- **Corrections** :
  - Étiquette `.tag.lock` qui flottait en haut de la page (conflit avec le cadenas `.lock` en absolu) → `.tag.locktag`.
  - Favicon intégré en SVG (data URI) : plus de requête réseau hors ligne.
  - Service Worker `tqc-v5`.
- **Tests** : `npm test` 36/36. `tests/ui_smoke.mjs` 55/55 (P0, P1, P2 : Retour ×3, comparaison, ARIA, ≥ 44 px, contraste, clavier, 320 px et zoom 200 % sur 7 routes, étiquettes dans le flux, hors ligne, aucune erreur console).
- **Toujours non vérifié** : Safari iOS / PWA installée / mode avion sur téléphone, temps réel au 95e centile, lecteur d'écran réel, client live du 2/12.


## État de reprise — 29/11/2026 (nuit), Claude Code (Opus 5.5) : audit P1 livré

- **P1.1** : carte d'action collante `#action-bar` en haut de Flex (compo à jouer, raison, alternative) et du Coach (action, raison, condition ou autre direction).
  - Fondu uniquement au changement de route (`.view.fade`), plus à chaque saisie.
  - La grande carte du dessous ne montre plus que le détail (« Pourquoi … »).
- **P1.2** :
  - `scoreComps` renvoie `playable`, `blockers` et `itemsDetail` (composants compatibles / recettes / objets prêts).
  - Bloquants : carry ou tank verrouillé, fast 9 avec PV bas ou défaites, économie insuffisante, reroll tardif sans ses unités, niveau 8 lointain.
  - Flex : « Jouables maintenant », bloc « Cible si… », et une ligne « Personnalisé avec ta partie ».
- **P1.3** : `pivots` utilise les objets saisis, sinon les objets idéaux (`estimated`).
  - Transferts classés `validé` / `temporaire` / `aucune` selon la famille d'objet.
  - Coût minimal = unités manquantes du plateau jouable au niveau visé. `unlocksLeft` liste les déblocages restants.
  - La route `#/pivot/:id` n'écrit plus `compId` (`view.pivotFrom`) ; bouton « Passer sur … » explicite.
- **P1.4** :
  - `meta.dataVersion`, `history`, `lockedCount` et `launchCheck`.
  - Chaque déblocage a un `status` (`pbe` ou `contesté`) et une `source`, avec `alt` pour Mordekaiser et Aphelios.
  - 32 officiels + 4 contestés (disponibles par défaut). K/DA 21 et Ionic Spark 10 sont dans `pbeOnly`.
  - Fiche compo : badges « Plateau : guide / calculé » et « Placement : calculé ».
- **P1.5** :
  - L'appli valide les 6 JSON ensemble (`validateDb`) et garde un instantané validé dans localStorage (`tqc:data-snapshot`).
  - En cas de HTTP en erreur, de publication incohérente ou de hors-ligne : instantané utilisé et badge « Secours » ou « Hors ligne ».
  - Le Service Worker (`tqc-v4`) sert le cache, marqué `X-TQC-Cache`, si la réponse réseau n'est pas OK.
  - Plus › Données affiche la source et l'état « Prêt hors ligne ».
- **Tests** : `npm test` 33/33. `tests/ui_smoke.mjs` sans échec (P0 + P1 : barre d'action, 2 interactions → 25 ms sur Mac, 503, publication partielle, pivot sans effet de bord, hors ligne).
- **Non vérifié** :
  - Temps réel sur téléphone (95e centile) et démarrage à froid.
  - Safari iOS, PWA installée, mode avion sur iOS et Android.
  - Fallback 503 au niveau du Service Worker (test fait au niveau de l'appli, Service Worker contourné).
  - Comparaison avec le client live (après le 2/12).


## État de reprise — 29/11/2026 (soir), Claude Code (Opus 5.5) : audit P0 corrigé

- **Demande** : audit externe (P0/P1/P2). Seuls les trois **P0** sont livrés ; P1 et P2 restent ouverts.
- **P0.1 faisabilité** (`js/engine.js` `rollLevel`) :
  - Passe finale de faisabilité : XP à 4 or, actualisation à 2 or.
  - À moins de 2 or : aucune dépense. À moins de 4 or : pas de LEVEL UP ni de PUSH LEVEL 9.
  - Repli explicite (vendre le banc si PV critiques) et champ `condition` pour toute montée de niveau (l'XP restante n'est pas saisie).
  - « Je perds » interdit PUSH LEVEL 9, en Fast 8 comme en Fast 9.
- **P0.2 déblocages** :
  - `availability(input)` : disponible si sans quête, cochée, possédée ou statut « partiel » (signalé à part comme incertain).
  - Branchée dans `scoreComps` (pénalité et raison 🔒), `boardAtLevel(c, lvl, avail)`, `craftPlan` (porteur `holderFor` pour les carries/tank verrouillés, champ `for`), `lookFor`, `transition` (`prepare`, `uncertain`, `holdTemp`) et `pivots`.
  - `app.js` transmet `unlocked`. Cocher dans Unlock actualise le Coach.
- **P0.3 Smeech** :
  - `smeechRoute` cherche, sans Smeech, l'ajout le moins cher atteignant 8 traits non uniques au niveau 9 (unités supposées 2★).
  - Goth Baddie : ajouter Gragas (K/DA + Juggernaut), puis le remplacer par Smeech. Onglet « Quête Smeech » dans la fiche ; bloc quête dans Transition à partir du niveau 8.
- **Tests** :
  - `npm test` : 25/25 (dont 10 issus de l'audit : 3 cas reproduits, invariant d'or sur plus de 20 000 combinaisons, Jinx, Smeech).
  - `tests/ui_smoke.mjs` : 27/27 en local, dont 6 scénarios P0.
- **Reste à faire (audit)** :
  - P1.1 : carte d'action en haut, sans tout re-rendre.
  - P1.2 : jouable maintenant / cible ; compatibles, recettes, objets.
  - P1.3 : pivots sur l'inventaire réel ; ne pas écrire `compId` en consultant.
  - P1.4 : données du patch live ; 32 contre 36 déblocages ; palier K/DA 21.
  - P1.5 : Service Worker sur HTTP 503 et publication partielle.
  - P2 : augments structurés, Retour interne, contraste et cibles de 44 px.

## État précédent — 29/11/2026, Claude Code (Opus 5.5)

- **Objectif** : PWA personnelle d'aide à la décision TFT Set 19 (Prismatic Tour, sortie le 2/12/2026), utilisable hors ligne sur le téléphone. Projet indépendant de Shadow.
- **Fait** : première version complète.
  - `index.html`, `css/app.css`, `js/app.js` (vues), `js/ui.js` (plateau hexagonal, portraits), `js/store.js` (localStorage), `js/engine.js` (moteur pur).
  - `sw.js` (hors ligne ; données en réseau d'abord ; `VERSION` = tqc-v2), `manifest.webmanifest`, `icons/`.
  - Données dans `data/` : 94 unités, 47 traits, 36 déblocages, 21 compos, 61 objets, 63 augments.
  - Outils : `tools/seed_units_traits.py` (génération initiale), `tools/build_assets.py` (objets, augments et icônes depuis CommunityDragon), `tools/make_icons.py`.
- **Tests exécutés** :
  - `npm test` : 15/15.
  - `node tests/ui_smoke.mjs` (Chrome sans fenêtre, 390×844) : 21/21. Couvre Flex, fiche compo, Roll/Level, transition, contesté, déblocages, augments, Diamond, Service Worker, rechargement hors ligne et aucune erreur console.
- **En ligne (29/11, accord de Jérémy)** : https://kyosukerr.github.io/tft-quick-coach/. Dépôt public https://github.com/Kyosukerr/tft-quick-coach (branche `main`, GitHub Pages depuis `/`). `tests/ui_smoke.mjs` passe aussi sur le site en ligne (21/21, hors ligne compris).
- **Non vérifié** : installation réelle sur iPhone ou Android.
- **Publier une mise à jour** : modifier les fichiers, `npm test`, puis `git commit` et `git push`. Pages redéploie en environ 1 min.
- **Limites connues** :
  - Données PBE.
  - Les plateaux intermédiaires et les positions sont calculés, pas tirés des guides.
  - Les textes d'augments sont en anglais (client actuel). L'effet de Light Up the Sky est inconnu.
  - Le statut de déblocage de Nasus, Renata, Galio et Syndra est contesté entre sources.
- **Prochaine étape** :
  1. Après le patch 19.1 (2/12), revérifier les déblocages, les paliers et les compos.
  2. Passer `meta.dataStatus` à `live`.
  3. Si CommunityDragon extrait le Set 19, relancer `tools/build_assets.py --refresh`.
