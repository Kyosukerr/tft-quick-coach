# Passation — TFT Quick Coach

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
