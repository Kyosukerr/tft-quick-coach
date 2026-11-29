# Passation — TFT Quick Coach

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
