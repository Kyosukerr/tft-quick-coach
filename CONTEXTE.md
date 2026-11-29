# Passation — TFT Quick Coach

## État de reprise — 29/11/2026, Claude Code (Opus 5.5)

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
