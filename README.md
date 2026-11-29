# TFT Quick Coach — Road to Diamond

Assistant de décision TFT **Set 19 « Prismatic Tour »**, à utiliser sur le téléphone pendant une partie.
C'est une PWA (application web installable) : elle fonctionne hors ligne, sans serveur, sans IA et sans crédit API.

## Ce que fait l'appli

| Onglet | Usage en partie |
|---|---|
| **Partie** (écran d'ouverture) | Compo active, stage, PV, plateau et or en un toucher chacun. Quatre raccourcis : **Je roll** (3 cibles, règle d'arrêt), **Faire un objet** (2 touches sur les composants), **Contesté** (meilleur pivot faisable, voir ou jouer, annulable), **Monter / éco**. Plus : ↶ annuler, augments, quêtes, plateau et placement, chronomètre (Plus › Données). |
| **Flex** | Touche une direction (AD, AP, AS, Bruiser, Mixte, Reroll, Fast 8, Fast 9) et/ou tes composants : le top 3 des compos s'affiche aussitôt, avec carry, tank, objets utiles, niveau de roll, difficulté, pivots et déblocages. |
| **Compos** | 21 compos PBE. Pour chacune : plateau hexagonal (Early, niveaux 5 à 9, 10 si utile), traits actifs, achète/garde/vends, objets BIS + alternatives, porteurs temporaires, augments, emblèmes, déblocages, plan par stage, « à éviter si », pivots. |
| **Coach** | *Roll / Level* (stage + situation → ROLL, LEVEL UP, SAVE GOLD, STABILISE, SLOW ROLL, PUSH LEVEL 9, avec l'or à garder et les unités à chercher). *Transition* (stage, niveau, PV, or, champions et étoiles, objets, augment, compos contestées → achète / garde / vends / équipe / plateau final). *Contesté* (pivots : unités gardées, remplacées, objets transférés, coût et difficulté). |
| **Unlock** | Les 36 champions à débloquer : condition, niveau, astuce, compos concernées, case à cocher. |
| **Plus** | Augments (recherche, filtres, compos compatibles et à éviter, impact économie et transitions), Road to Diamond (rang, LP, historique, place moyenne, top 4, victoires, stats par compo, favoris), sources et version des données. |

Aucun score n'est présenté comme une probabilité de victoire. Les classements sont des correspondances comptées (objets utiles, champions gardés) et des règles explicites.

## Lancer en local (Mac)

```bash
cd ~/Desktop/TFT-Quick-Coach
python3 -m http.server 8765
# puis ouvrir http://localhost:8765
```

## Mettre en ligne (gratuit) puis installer sur le téléphone

Pour que le mode hors ligne marche sur le téléphone, l'appli doit être servie en **HTTPS**. Deux options gratuites :

**GitHub Pages**

```bash
cd ~/Desktop/TFT-Quick-Coach
git init && git add . && git commit -m "TFT Quick Coach"
gh repo create tft-quick-coach --public --source=. --push
gh api -X POST repos/{owner}/tft-quick-coach/pages -f "source[branch]=main" -f "source[path]=/"
```

L'adresse sera `https://<compte>.github.io/tft-quick-coach/` (en ligne au bout d'une minute environ).

**Netlify Drop** : glisser le dossier sur https://app.netlify.com/drop.

**Installation**

- iPhone : ouvrir l'adresse dans **Safari**, puis Partager › « Sur l'écran d'accueil ».
- Android : **Chrome** › ⋮ › « Installer l'application ».
- L'ouvrir une fois avec Internet. Ensuite tout (données et ~200 icônes) est en cache et fonctionne en mode avion.

## Mettre à jour les données à chaque patch

Les données sont dans `data/`. Ce sont des fichiers JSON indépendants de l'interface :

- `meta.json` : patch, date, statut PBE/live, sources. **Changer `updated` et `version`** à chaque mise à jour.
- `champions.json` : coût, traits, placement (`front` ou `back`), déblocage (`cond`, `level`, `tip`, `status`).
- `traits.json` : paliers et effet court.
- `comps.json` : compositions. Les unités sont référencées par leur `id`, les objets et augments par leur nom anglais.
- `items.json` et `augments.json` : générés par `tools/build_assets.py`.

Après une modification :

```bash
python3 tools/build_assets.py   # si un nouvel objet ou augment est cité (télécharge aussi les icônes)
npm run manifest                # OBLIGATOIRE : recalcule data/manifest.json (version + empreinte des 6 fichiers)
npm test                        # vérifie les références et que le manifeste est à jour
```

Publier les **sept** fichiers ensemble (`data/*.json` + `data/manifest.json`). L'appli vérifie que les six fichiers de données correspondent aux empreintes du manifeste et que `meta.dataVersion` est la sienne. Si un seul diffère (publication partielle, cache), elle garde le jeu précédent et affiche « Secours ». Elle n'enregistre un nouveau jeu qu'une fois les six fichiers validés.

Une fois en ligne, il suffit de republier les JSON. Sur le téléphone, *Plus › Données › Vérifier les mises à jour* les recharge : les données passent par le réseau d'abord, avec le cache en secours. Si tu modifies le code (`js/`, `css/`, `index.html`), augmente `VERSION` dans `sw.js` pour forcer la mise à jour de la coquille.

## Tests

```bash
npm test                    # moteur : 44 tests (données, faisabilité Roll/Level, déblocages, quête Smeech, jouable/cible, pivots réels, augments structurés)
npm run serve &             # puis, dans un autre terminal :
node tests/ui_smoke.mjs     # interface dans Chrome sans fenêtre : 84 vérifications (parcours En partie, iPhone, 320 px, zoom 200 %, clavier, 503, hors ligne)
```

## Fiabilité des données (29/11/2026)

- **Statut PBE.** Le Set 19 sort le 2 décembre (patch 19.1) : chiffres, quêtes et compos peuvent changer.
- Unités et traits : tft.ninja (fichiers PBE du 23/11), recoupés avec tftsense.gg. Paliers et déblocages : SenseOS (20/11), recoupés avec tftcoach.
- Compos : guides PBE de TFTAcademy. Les conseils sont reformulés.
- Les plateaux des niveaux intermédiaires et les positions sur le plateau sont **calculés par l'appli** à partir de l'ouverture et du plateau final des guides.
- Déblocage incertain pour Nasus, Renata Glasc, Galio et Syndra (les sources se contredisent). Mordekaiser : 10 ou 11 étoiles Pentakill selon la source.
- « Light Up the Sky » est un augment Ionic Spark du Set 19 dont l'effet exact n'est pas publié dans les sources consultées.
- Le prototype initial contenait des erreurs, corrigées ici. Thresh, Jinx, Gwen, Vayne et Pyke sont des unités **à débloquer**. Draven est **Illbeats**/Trickshot. « The Axe Factor » n'existe pas.

Assistant manuel : l'appli ne lit aucune donnée du jeu et n'automatise aucune action. Projet de fan non approuvé par Riot Games ; noms et icônes © Riot Games.
