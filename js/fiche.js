// Écran « Antisèche » : les règles du early en onglets, une touche par onglet. Contenu fixe, tiré des
// guides (BunnyMuffins, TFTSense, Wasianiverson, TFT Academy, dpei) : choix du 2-1, plan A, plan B,
// PV et roll, objets et plateau, fin de partie (niveau 9, top 1 ou top 4, placement des 3 derniers). L'onglet du plan choisi s'ouvre en premier.
import { PLAN_CHECKS, planVerdict } from "./engine.js";

const TABS = [["choix", "2-1"], ["A", "Plan A"], ["B", "Plan B"], ["pv", "PV"], ["obj", "Objets"], ["fin", "Fin"]];

const rows = (list) => `<table class="f-tbl">${list.map(([r, t, cls]) => `<tr><td class="f-r${cls ? ` ${cls}` : ""}">${r}</td><td>${t}</td></tr>`).join("")}</table>`;

function tabChoix(g) {
  const checks = g.planChecks || [];
  const v = planVerdict(checks);
  return `<div class="g-card"><div class="g-title">Au 2-1, avant l'augment</div>
    <div class="f-checks">${PLAN_CHECKS.map(([k, l]) => `<button class="f-check ${checks.includes(k) ? "on" : ""}" data-act="gcheck" data-v="${k}"><span class="f-box">${checks.includes(k) ? "✓" : ""}</span>${l}</button>`).join("")}</div>
    ${rows([["2-3 oui", "<b>Plan A</b> : niveau 4, slamme, joue pour gagner. Augment objet ou combat.", "good"], ["1 oui", "<b>Attends un round</b> au niveau 3, cherche l'amélioration, puis choisis A ou B.", "warn"], ["0 oui", "<b>Plan B</b> : pas d'XP, augment économie, perds par peu.", "bad"]])}
    <div class="f-verdict ${v === "A" ? "good" : v === "B" ? "bad" : "warn"}">Toi : ${v === "A" ? "Plan A" : v === "B" ? "Plan B" : "attends un round"}</div>
    <div class="f-warn">Jamais victoire-défaite-victoire. Choisis un plan et garde-le jusqu'au 3-2.</div></div>
    <div class="g-card"><div class="g-title">Scout</div><div class="g-tip">Tout le lobby perd exprès : un plateau moyen gagne 5 rounds, passe en A. Tout le monde est fort : passe en B.</div></div>`;
}

function tabA() {
  return `<div class="g-card"><div class="g-title good-t">Plan A : série de victoires</div>
    ${rows([["2-1", "Niveau 4, slamme sur ton 2★, plateau le plus fort"], ["2-5", "Niveau 5"], ["3-1", "Niveau 6 si la série tient (sinon au 3-2)"], ["3-5", "Niveau 7 si tu gardes 30 or ou plus"], ["4-1", "Économise"], ["4-2", "<b>Niveau 8 + roll</b> jusqu'à stable", "bad"], ["Stage 5", "Niveau 9 seulement si tu vises la 1re place"]])}
    <div class="f-note">Garder la série se rentabilise : ~10 or après 1-2 victoires, ~20 après 3-4, ~30 après 5+.</div>
    <div class="f-warn">Série cassée en stage 3 : ne repars pas en défaites, essaie de regagner.</div></div>`;
}

function tabB() {
  return `<div class="g-card"><div class="g-title bad-t">Plan B : perdre exprès, puis stabiliser</div>
    ${rows([["2-1", "Pas d'XP, augment éco, garde tes paires (ne vends pas ton plateau)"], ["2-3", "Niveau 4 seulement si 10 or en trop"], ["2-4", "Carrousel en premier : le composant qui manque"], ["2-7", "Niveau 5"], ["3-2", "<b>Niveau 6 + roll</b> : le tournant", "bad"], ["3-5", "Niveau 7 si 40 or ou plus, débloque Jinx, Kayle ou Alune"], ["4-1", "Niveau 8 + roll (roll au 7 si PV < 35)"], ["4-2", "Remonte au 8 si tu es resté au 7, roll jusqu'à stable"], ["Stage 5", "Reste niveau 8, vise le top 4"]] )}</div>
    <div class="g-card"><div class="g-title">Au 3-2, selon ton or</div>
    ${rows([["40-50 or", "Niveau 6, roule jusqu'à 20-30"], ["25-40 or", "Niveau 6, roule jusqu'à 10 si tu as des paires"], ["< 25 or", "Niveau 6 seulement, ton meilleur plateau"], ["PV < 35", "Roule jusqu'à 0-10 or"]])}
    <div class="f-note">Rien après 20 or : arrête. Ensuite garde 20 et roule seulement l'or au-dessus. Augment du 3-2 : combat ou objet.</div>
    <div class="f-warn">Plan B ≠ fast 8. Pas de Zeri fast 9, Sona ou Beach Pop après une série de défaites.</div></div>`;
}

function tabPv() {
  return `<div class="g-card"><div class="g-title">Tes PV au stage 3 (boutons PV du guide)</div>
    ${rows([["> 65", "Suis ton plan, pic au 4-1 ou 4-2", "good"], ["35-65", "<b>Dépense au 3-2</b> : niveau 6 + roll", "warn"], ["< 35", "<b>Roule maintenant</b>, jusqu'à 0-10 or", "bad"]])}
    <div class="f-note">Une défaite ≈ 5 PV en stage 2, 10 en stage 3, 12 en stage 4. Garde toujours de quoi encaisser 2 défaites.</div></div>
    <div class="g-card"><div class="g-title">Roll ou stop ?</div>
    <div class="f-two"><div><b class="good-t">Roule si</b><ul><li>il ne te reste que 2 défaites</li><li>tu as plein de paires</li><li>il manque 1 copie pour un gros pic</li></ul></div>
    <div><b class="bad-t">Arrête si</b><ul><li>le prochain combat est gagnable</li><li>ton plateau est au max pour ton niveau</li><li>tu as atteint ta limite, fixée avant</li></ul></div></div>
    <div class="f-note">Bon niveau pour rouler : 1-coût niv. 5 · 2-coûts niv. 6 · 3-coûts niv. 7 · 4-coûts niv. 8.</div></div>`;
}

function tabObj() {
  return `<div class="g-card"><div class="g-title">Objets</div>
    <div class="g-tip"><b>1er objet → ton tank.</b> 2e et 3e → ton carry 2★. Tout sur une seule unité.</div>
    <div class="f-lab good-t">Slamme tôt</div><div class="g-tip">Gargoyle Stoneplate · Warmog · Crownguard · Bramble Vest · Sunfire · Morello (anti-soin obligatoire) · Shojin · Blue Buff · Guinsoo · Infinity Edge · Last Whisper</div>
    <div class="f-lab bad-t">Pas tôt</div><div class="g-tip">Dragon's Claw · Adaptive Helm · QSS · Gunblade · Giant Slayer · Edge of Night · Thief's Gloves</div></div>
    <div class="g-card"><div class="g-title">Plateau, chaque round</div><ul class="f-ul">
    <li>2-3 vrais tanks devant (pas d'assassin)</li><li>2★ avant les traits : joue tes 2★ même hors compo</li><li>Remplace l'unité la plus faible</li><li>Pas de 3-coûts inutile sur le banc</li><li>Carries côte à côte, unités groupées</li><li>Défaite : déplace tes unités</li></ul></div>
    <div class="g-card"><div class="g-title">Set 19</div><ul class="f-ul">
    <li>Bonnes ouvertures : Ziggs 2★ + objet (débloque Kobuko), Slayer + Sett, Frontman, Bodyguard, Juggernaut</li>
    <li>Pièges : K/DA, Pentakill ou Rock en vertical</li>
    <li>Pour te stabiliser au niveau 7 : Jinx, Kayle, Alune</li>
    <li>Ne vends pas une unité débloquée</li></ul></div>`;
}

function tabFin() {
  return `<div class="g-card"><div class="g-title">Stage 5 : niveau 9 ou roll au 8 ?</div>
    ${rows([["PV ≤ 35", "<b>Roule tout</b> au 8 : ton meilleur plateau maintenant", "bad"], ["36-65", "Reste 8, roule l'or au-dessus de 50. Monte 9 seulement si tu gagnes", "warn"], ["PV > 65", "<b>Monte 9 au 5-1 ou 5-2</b>, puis roule l'or au-dessus de 30", "good"]])}
    <div class="f-note">Au 9 avec de la marge : ne roule pas à 0, refais ton or et roule quand tu perds. Niveau 10 vers 6-1, seulement si ton plateau gagne déjà.</div>
    <div class="f-warn">Jamais un niveau 9 avec un plateau en 1★ : 4-coûts 2★ au 8 d'abord. Plan B : reste 8, niveau 9 seulement si tu es dans les 2 premiers.</div></div>
    <div class="g-card"><div class="g-title">Top 1 ou top 4 ?</div>
    <div class="f-two"><div><b class="bad-t">Joue le top 4</b><ul><li>tu es dans les 4 derniers en PV</li><li>tu perds contre les 2 plus forts</li><li>→ roule, stabilise</li></ul></div>
    <div><b class="good-t">Joue le top 1</b><ul><li>tu as plus de PV que les 4 derniers</li><li>ton plateau gagne déjà</li><li>→ garde l'or, monte, améliore</li></ul></div></div>
    <div class="f-warn">Top 3 ou finale avec peu de PV : dépense tout, chaque place compte.</div>
    <div class="f-note">Une défaite ≈ 15-20 PV en stage 5. L'or ne sert que s'il devient de la force avant que tu meures : ligne avant solide, carry stable, traits de base. Le reste après.</div></div>
    <div class="g-card"><div class="g-title">Placement, les 3 derniers</div><ul class="f-ul">
    <li><b>Scoute chaque round</b> : où est son carry, qui porte Zephyr, ses assassins, ce qu'il a sur le banc</li>
    <li><b>3 dernières secondes</b> : regarde ton adversaire, décale ton carry d'une case si besoin</li>
    <li><b>Zephyr</b> : repère son porteur, ton carry jamais sur la case en face</li>
    <li><b>Assassins</b> : carry au 2e rang entouré, ou dans un coin avec un tank collé</li>
    <li><b>Les deux</b> : évite d'abord la case Zephyr</li>
    <li><b>Gros sorts de zone</b> : écarte tes unités</li></ul>
    <div class="f-warn">Garde une base sûre, décale d'une case selon l'adversaire. Finale à 2 : place-toi contre SON plateau, change si tu viens de perdre.</div></div>
    <div class="g-card"><div class="g-title">Plateau final</div><ul class="f-ul">
    <li>Tous les objets sur le carry qui tient jusqu'au bout, pas de 2e carry sans objets</li>
    <li>Remplace l'unité la plus faible par un 5-coût seulement s'il a des objets ou un contrôle utile</li>
    <li>Stage 6 : plus de contrôle et d'utilitaire, pas juste plus de dégâts</li></ul></div>`;
}

export function viewFiche(g, ui) {
  const tab = TABS.some(([k]) => k === ui.ficheTab) ? ui.ficheTab : g.plan || "choix";
  const body = { choix: tabChoix, A: tabA, B: tabB, pv: tabPv, obj: tabObj, fin: tabFin }[tab](g);
  return `<div class="play guide fiche"><div class="g-top"><button class="g-nav" data-act="back" aria-label="Retour au guide">◂</button><div class="f-h">Antisèche</div></div>
    <div class="seg f-seg">${TABS.map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-act="ui" data-f="ficheTab" data-v="${k}">${l}</button>`).join("")}</div>
    ${body}</div>`;
}
