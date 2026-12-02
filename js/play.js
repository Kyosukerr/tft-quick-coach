// Écran « En partie » : un écran compact, quatre raccourcis au pouce, la décision sans défilement.
// Réutilise le moteur et l'état de partie ; chaque section porte data-part pour une mise à jour partielle.
import { STAGES, STYLES } from "./engine.js";
import { esc, starsTxt } from "./ui.js";

const HP_BUCKETS = [["bas", 25, "PV bas"], ["moyen", 50, "PV moyens"], ["haut", 80, "PV hauts"]];
const BOARD_STATES = [["lose", "Faible"], ["stable", "Stable"], ["win", "Fort"]];
const GOLD_STEPS = [0, 10, 20, 30, 50, 70];
const TOOLS = [
  ["roll", "Je roll", '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>'],
  ["craft", "Faire un objet", '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4"/>'],
  ["pivot", "Contesté", '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'],
  ["level", "Monter / éco", '<path d="M12 19V5M5 12l7-7 7 7"/>'],
];
const hpBucket = (hp) => (hp == null ? null : hp <= 35 ? "bas" : hp <= 65 ? "moyen" : "haut");
const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

export function makePlay(ctx) {
  const { G, store, view } = ctx;
  const E = () => ctx.E();
  const U = () => ctx.U();
  const db = () => ctx.db();
  view.craftSel = view.craftSel || [];

  function input() {
    const g = G();
    return { ...ctx.inputFromGame(), compId: g.compId, done: g.done, style: g.style };
  }
  const activeComp = () => {
    const g = G();
    return g.compId ? E().comp(g.compId) : null;
  };

  // --- En-tête compact : compo, annuler ------------------------------------------------
  function partStatus() {
    const c = activeComp();
    const auto = c ? null : E().scoreComps(input()).find((r) => r.playable)?.comp;
    const shown = c || auto;
    return `<div data-part="status" class="ps">
      <button class="ps-comp" data-act="sheet" data-v="comp" aria-label="Changer de compo">
        ${shown ? U().portrait(shown.carry.u, { size: "sm" }) : ""}
        <span class="grow"><span class="ps-k">${c ? "Ma compo" : "Compo suggérée"}</span><b>${shown ? esc(shown.name) : "Choisir"}</b></span><span class="chev">▾</span>
      </button>
      <button class="ps-icon" data-act="sheet" data-v="board" aria-label="Plateau et placement">▦</button>
      <button class="ps-icon" data-act="undo" aria-label="Annuler la dernière saisie" ${store.undoStack.length ? "" : "disabled"}>↶</button>
    </div>`;
  }

  // --- Stage : raccourci vers les stages de décision + stage suivant --------------------
  function partStages() {
    const g = G();
    const idx = STAGES.indexOf(g.stage);
    const next = STAGES[idx + 1];
    return `<div data-part="stages" class="pstages"><div class="pstages-row">${STAGES.map((s) => `<button class="pchip ${g.stage === s ? "on" : ""}" data-act="pstage" data-v="${s}">${s}</button>`).join("")}</div>
      ${next ? `<button class="pnext" data-act="pstage" data-v="${next}" aria-label="Stage suivant ${next}">${next} ▸</button>` : ""}</div>`;
  }

  // --- Saisie minimale : PV, plateau, or ----------------------------------------------
  function partState() {
    const g = G();
    const b = hpBucket(g.hp);
    const stale = g.stale ? " stale" : "";
    return `<div data-part="state" class="pstate">
      <div class="prow${stale}"><span class="plab">PV</span>${HP_BUCKETS.map(([k, v, l]) => `<button class="pseg ${b === k ? "on" : ""}" data-act="php" data-v="${v}" aria-label="${l}">${k}</button>`).join("")}</div>
      <div class="prow"><span class="plab">Plateau</span>${BOARD_STATES.map(([k, l]) => `<button class="pseg st-${k} ${g.state === k ? "on" : ""}" data-act="pset" data-f="state" data-v="${k}">${l}</button>`).join("")}</div>
      <div class="prow${stale}"><span class="plab">Or</span>${GOLD_STEPS.map((v) => `<button class="pseg sm ${g.gold === v ? "on" : ""}" data-act="pset" data-f="gold" data-v="${v}">${v === 70 ? "70+" : v}</button>`).join("")}</div>
    </div>`;
  }

  // Hypothèses qui influencent le conseil
  function partHyp() {
    const g = G();
    const c = activeComp();
    const bits = [];
    if (!g.stage) bits.push("stage ?");
    if (g.level == null) bits.push(`niv. ${E().defaultLevel(g.stage ? Number(g.stage[0]) + Number(g.stage[2]) / 10 : 3.2, c?.style || "fast8")} supposé`);
    if (g.gold == null) bits.push("or ?");
    if (!g.state) bits.push("plateau ?");
    if (!g.champs.length) bits.push("étoiles non saisies");
    if (g.stale) bits.push(`PV et or de ${g.stage} à vérifier`);
    if (g.augments.length) bits.unshift(`augments : ${g.augments.join(" + ")}`);
    return `<div data-part="hyp" class="phyp">${ctx.offlineBadge()}${bits.length ? "Hypothèses : " + bits.map(esc).join(" · ") : "Toutes les infos utiles sont saisies."}</div>`;
  }

  // --- Résultat du raccourci actif ------------------------------------------------------
  const rollsNow = (r) => ["ROLL", "SLOW ROLL", "STABILISE"].includes(r.decision.action);
  function resultRoll() {
    const r = E().rollPlan(input());
    const targets = r.targets.map((t, i) => `<div class="tgt"><span class="tgt-n">${i + 1}</span>${U().portrait(t.id, { size: "sm", stars: t.have })}<span class="grow"><b>${esc(E().unit(t.id).name)}</b> <span class="dim">${t.kind === "first" ? (t.target > 1 ? `1re copie → ${starsTxt(t.target)}` : "1re copie") : `→ ${starsTxt(t.target)}`}</span></span><button class="done-btn" data-act="pdone" data-v="${t.id}" data-t="${t.target}" aria-label="${esc(E().unit(t.id).name)} fait">fait</button></div>`).join("");
    const rep = r.replacements.map((x) => `🔒 ${esc(E().unit(x.locked).name)} verrouillé${x.holder ? ` → garde <b>${esc(E().unit(x.holder).name)}</b>` : ""}`).join(" · ");
    return { act: rollsNow(r) ? r.decision.action : `${r.decision.action} · pas de roll`, cls: r.decision.action.replace(/ /g, "_"), body: `${targets || '<div class="dim">Aucune cible : ton plateau est complet pour ce niveau.</div>'}
      ${rep ? `<div class="pline">${rep}</div>` : ""}
      <div class="pline gold">${esc(r.stop.gold)} ${esc(r.stop.board)}</div>`, fallback: r.fallback, details: () => {
        const d = r.decision;
        return `${ctx.decisionCard(d)}${r.replacements.map((x) => `<div class="card"><b>${esc(E().unit(x.locked).name)}</b> : ${esc(x.cond)}${x.level ? ` (niv. ${x.level}+)` : ""}</div>`).join("")}${r.conditions.length ? `<p class="note">${r.conditions.map(esc).join(" ")}</p>` : ""}`;
      } };
  }

  const COMPONENTS = () => db().items.filter((i) => i.kind === "component" && !["Spatula", "Frying Pan"].includes(i.name));
  // Bande de composants permanente : 2 touches depuis n'importe quel raccourci donnent la recette
  function partCpad() {
    const sel = G().tool === "craft" ? view.craftSel : [];
    return `<div data-part="cpad" class="cpad" aria-label="Composants : touches-en deux pour la recette">${COMPONENTS().map((i) => { const n = sel.filter((x) => x === i.name).length; return `<button class="cbtn ${n ? "on" : ""}" data-act="pcraft" data-v="${esc(i.name)}" aria-label="${esc(i.fr || i.name)}"><img src="${i.icon}" alt="">${n ? `<span class="count">${n}</span>` : ""}</button>`; }).join("")}</div>`;
  }
  function resultCraft() {
    const sel = view.craftSel;
    const pad = "";
    if (sel.length < 2) return { act: sel.length ? `${esc(E().item(sel[0]).fr)} + ?` : "Touche 2 composants", cls: "", body: `<div class="pline">${sel.length ? "Touche le 2e composant juste en dessous." : "Touche deux composants dans la bande juste au-dessus des raccourcis (deux fois le même si besoin)."}</div>`, fallback: null, details: () => stockDetails() };
    const a = E().craftAdvice(sel[0], sel[1], input());
    const who = a.holderNow ? `${esc(E().unit(a.holderNow).name)}${a.transfer && a.finalHolder ? ` <span class="dim">puis ${esc(E().unit(a.finalHolder).name)}</span>` : ""}` : `<span class="dim">${esc(a.profile || "le porteur qui en profite le plus")}</span>`;
    return { act: `${a.verdict === "maintenant" ? "FABRIQUE" : "ATTENDS"} · ${esc(a.item.name)}`, cls: a.verdict === "maintenant" ? "LEVEL_UP" : "SAVE_GOLD",
      body: `<div class="craft-res">${U().itemIco(a.item.name, "lg")}<div class="grow"><div><b>${esc(a.item.name)}</b> <span class="dim">${a.recipe.map((x) => esc(E().item(x).fr)).join(" + ")}</span></div><div>Sur : ${who}</div></div></div><div class="pline">${esc(a.reason)}</div>`,
      fallback: null, details: () => stockDetails(a) };
  }
  function stockDetails(a) {
    const g = G();
    const recipes = a?.stock.recipes || [];
    return `<div class="card"><dl class="kv"><dt>Composants en stock</dt><dd>${g.components.length ? g.components.map((x) => esc(E().item(x)?.fr || x)).join(", ") : "aucun saisi"}</dd>
      <dt>Objets complets</dt><dd>${g.items.length ? g.items.map(esc).join(", ") : "aucun saisi"}</dd>
      <dt>Recettes possibles</dt><dd>${recipes.length ? recipes.map(esc).join(", ") : "—"}</dd></dl>
      <div class="note">Consulter une recette ne retire rien de ton stock. Saisis ton stock dans « Coach complet › Transition ».</div></div>`;
  }

  function resultPivot() {
    const c = activeComp();
    if (!c) return { act: "Choisis ta compo", cls: "", body: `<button class="btn full" data-act="sheet" data-v="comp">Choisir la compo que je joue</button>`, fallback: null, details: () => "" };
    const r = E().bestPivot(c.id, input());
    const p = r.best;
    if (!p) {
      const later = r.later;
      const st = r.stabilize;
      return { act: "Stabilise ce round", cls: st?.action?.replace(/ /g, "_") || "SAVE_GOLD",
        body: `<div class="pline">${later ? "Pas assez d'or pour pivoter maintenant." : "Aucun pivot faisable maintenant (unités ou déblocages)."}</div>
        ${st ? `<div class="pline"><b>${esc(st.action)}</b> : ${esc(st.why[0] || "")}</div>` : ""}
        ${later ? `<div class="pline gold">Pour plus tard : <b>${esc(later.pivot.comp.name)}</b> · ~${later.pivot.goldMin} or, il manque ${later.missing} or.</div>
          <button class="btn ghost full" style="margin-top:6px" data-act="go" data-v="#/comp/${later.pivot.comp.id}">Voir ${esc(later.pivot.comp.name)}</button>` : r.intermediate ? `<div class="pline">Transition possible plus tard : <b>${esc(r.intermediate.comp.name)}</b> (garde ${r.intermediate.kept.length} unités).</div>` : ""}`,
        fallback: null, details: () => (later ? ctx.pivotCard(later.pivot) : r.intermediate ? ctx.pivotCard(r.intermediate) : "") };
    }
    const moved = p.transfers.filter((t) => t.to && t.kind !== "aucune");
    return { act: `PIVOT · ${esc(p.comp.name)}`, cls: "SLOW_ROLL",
      body: `<div class="pline">${p.estimated.units ? "⚠️ unités estimées · " : ""}${p.estimated.items ? "⚠️ objets estimés · " : ""}transition ${esc(p.difficulty)} · ~${p.goldMin} or${p.unlocksLeft.length ? ` · 🔒 ${p.unlocksLeft.map((u) => esc(E().unit(u).name)).join(", ")}` : ""}</div>
        ${p.kept.length ? `<div class="prow-u"><span class="tag keep">GARDE</span>${p.kept.slice(0, 5).map((u) => U().portrait(u, { size: "sm" })).join("")}</div>` : ""}
        <div class="prow-u"><span class="tag buy">CHERCHE</span>${p.toBuy.slice(0, 3).map((u) => `${U().portrait(u, { size: "sm" })}`).join("")}<span class="dim">${p.toBuy.slice(0, 3).map((u) => esc(E().unit(u).name)).join(", ")}</span></div>
        ${moved.length ? `<div class="pline">${moved.slice(0, 3).map((t) => `${esc(t.name)} → ${esc(E().unit(t.to).name)}`).join(" · ")}</div>` : ""}
        <div class="row" style="gap:8px;margin-top:6px"><button class="btn ghost grow" data-act="go" data-v="#/comp/${p.comp.id}">Voir le pivot</button><button class="btn grow" data-act="pplay" data-v="${p.comp.id}">Jouer ce pivot</button></div>`,
      fallback: r.condition, details: () => ctx.pivotCard(p) + r.others.map(ctx.pivotCard).join("") };
  }

  function resultLevel() {
    const c = activeComp();
    const g = G();
    if (!g.stage || !g.state) return { act: "Stage + plateau", cls: "", body: `<div class="pline">Touche le stage puis l'état de ton plateau.</div>`, fallback: null, details: () => "" };
    const d = E().rollLevel({ ...input(), style: g.style || c?.style || "fast8", compId: c?.id || null });
    return { act: esc(d.action), cls: d.action.replace(/ /g, "_"), body: `${d.keep != null && (g.gold == null || g.gold >= d.keep) ? `<div class="pline gold">Garde au moins ${d.keep} or</div>` : ""}<div class="pline">${esc(d.why[0] || "")}</div>`,
      fallback: d.condition || d.why[1] || null, details: () => ctx.decisionCard(d) };
  }

  const RESULT = { roll: resultRoll, craft: resultCraft, pivot: resultPivot, level: resultLevel };
  function partResult() {
    const g = G();
    const r = (RESULT[g.tool] || resultRoll)();
    view.playDetails = r.details;
    return `<div data-part="result" class="presult dec-${r.cls}" role="status" aria-live="polite">
      <div class="pact">${r.act}</div>
      <div class="pbody">${r.body}</div>
      ${r.fallback ? `<div class="pfall">Sinon : ${esc(r.fallback)}</div>` : ""}
      <button class="pdetails" data-act="pdetails" aria-expanded="${!!view.showDetails}">${view.showDetails ? "Masquer les détails" : "Détails"}</button>
    </div>`;
  }

  function partTools() {
    const g = G();
    return `<div data-part="tools" class="ptools">${TOOLS.map(([k, l, ic]) => `<button class="ptool ${g.tool === k ? "on" : ""}" data-act="ptool" data-v="${k}">${svg(ic)}<span>${l}</span></button>`).join("")}</div>`;
  }

  function partExtra() {
    const c = activeComp();
    const g = G();
    const t = c ? E().transition({ ...input(), stage: g.stage || "3-2", compId: c.id }) : null;
    const quests = t ? t.prepare.length + (t.quest ? 1 : 0) : 0;
    return `<div data-part="extra" class="pextra">
      <button class="chip sm" data-act="sheet" data-v="aug">Augments</button>
      <button class="chip sm" data-act="sheet" data-v="quests">Quêtes${quests ? ` · ${quests}` : ""}</button>
      <button class="chip sm" data-act="go" data-v="#/coach">Coach complet</button>
      <button class="chip sm" data-act="pnew">Nouvelle partie</button>
    </div>`;
  }

  function partDetails() {
    return `<div data-part="details" class="pdet">${view.showDetails && view.playDetails ? view.playDetails() : ""}</div>`;
  }

  // --- Feuilles : compo, augments, quêtes, plateau ------------------------------------------
  function sheetComp() {
    const g = G();
    const ranked = E().scoreComps(input());
    const favs = store.favs.map((id) => E().comp(id)).filter(Boolean);
    const sugg = ranked.filter((r) => r.playable).slice(0, 3).map((r) => r.comp);
    const btn = (c) => `<button class="chip ${g.compId === c.id ? "on" : ""}" data-act="pcomp" data-v="${c.id}">${esc(c.name)}</button>`;
    return `<h3>Ma compo</h3>
      ${favs.length ? `<div class="section-title">Favorites</div><div class="chips">${favs.map(btn).join("")}</div>` : ""}
      <div class="section-title">Suggérées pour ta partie</div><div class="chips">${sugg.map(btn).join("")}</div>
      <div class="section-title">Toutes</div><div class="chips">${db().comps.map(btn).join("")}</div>
      ${g.compId ? `<div class="spacer"></div><button class="btn ghost full" data-act="pcomp" data-v="">Laisser l'appli choisir</button>` : ""}`;
  }

  const augMatches = (q) => E().searchAugments(q);
  function sheetAug() {
    const names = store.ui.augCompare || [];
    const list = augMatches(view.playAugQuery || "").slice(0, 12);
    const cmp = names.length ? E().compareAugments(names, { ...input(), compId: G().compId }) : null;
    const top = cmp ? cmp.rows.find((r) => r.name === cmp.pick) : null;
    const mine = G().augments;
    return `<h3>Augments</h3>
      <div class="section-title">Pris <span class="dim">${mine.length}/3</span></div>
      ${mine.length ? `<div class="chips">${mine.map((n) => `<button class="chip sm on" data-act="paug" data-v="${esc(n)}" aria-label="Retirer ${esc(n)}">✓ ${esc(n)} ✕</button>`).join("")}</div>${augComps(mine)}` : `<p class="note">Touche « Je prends » sur l'augment choisi : l'appli en déduit la compo, le plateau et les objets.</p>`}
      <div class="section-title">Choix proposés</div>
      ${cmp ? `<div class="presult dec-${top ? "LEVEL_UP" : ""}" style="min-height:0">
        <div class="pact">${top ? `PRENDS · ${esc(top.name)}` : "Pas de différence nette"}</div>
        ${top ? `<div class="pline">${esc(top.pros[0] || "")}${top.cons[0] ? ` · compromis : ${esc(top.cons[0])}` : ""}</div>` : ""}
        ${cmp.rows.map((r) => `<div class="pline"><button class="link-btn" data-act="cmp" data-v="${esc(r.name)}" aria-label="Retirer ${esc(r.name)}">✕</button> <b>${esc(r.name)}</b>${r.profile.fr ? ` <span class="dim">(${esc(r.profile.fr)})</span>` : ""}${r.known ? "" : ' <span class="badge warn">PBE · effet incertain</span>'} <button class="chip sm" data-act="paug" data-v="${esc(r.name)}" ${mine.length >= 3 ? "disabled" : ""}>Je prends</button></div>`).join("")}
        <div class="note">${cmp.target ? `${cmp.auto ? "Comparé à" : "Pour"} ${esc(cmp.target.name)}` : ""}</div></div>` : `<p class="note">Cherche et touche les 3 augments proposés.</p>`}
      <input class="search" type="search" placeholder="Nom anglais, français, trait, héros ou mot-clé" value="${esc(view.playAugQuery || "")}" data-input="playAugQuery" autocomplete="off">
      <div class="chips" style="margin-top:8px">${list.map((a) => `<button class="chip sm ${names.includes(a.name) ? "on" : ""}" data-act="cmp" data-v="${esc(a.name)}">${esc(a.name)}${a.fr && a.fr !== a.name ? ` · ${esc(a.fr)}` : ""}</button>`).join("")}</div>
      ${names.length ? `<button class="link-btn" data-act="cmp-clear">Vider la comparaison</button>` : ""}`;
  }

  // Compos pour les augments pris (le premier oriente la partie : trait, héros, objets…)
  function augComps(names) {
    const g = G();
    const ranked = E().scoreComps({ ...input(), compId: null, augments: names });
    const fits = (r) => names.some((n) => E().augmentProfile(n).fitFor(r.comp) > 0);
    const list = ranked.filter(fits).slice(0, 3);
    const best = list[0]?.comp;
    const pools = names.map((n) => E().augmentInfo(n)).filter((i) => i.traitPool.length && !i.good.length);
    return `${list.length ? `<div class="chips" style="margin-top:8px">${list.map((x, i) => `<button class="chip ${g.compId === x.comp.id ? "on" : ""}" data-act="pcomp" data-v="${x.comp.id}">${i === 0 ? "★ " : ""}${esc(x.comp.name)}${x.playable ? "" : " · cible"}</button>`).join("")}</div>` : `<p class="note">Aucune compo intégrée ne met ces augments en valeur.</p>`}
      ${pools.map((i) => `<p class="note">Unités ${esc(i.aug.trait)} : ${i.traitPool.map((id) => esc(E().unit(id).name)).join(", ")}.</p>`).join("")}
      ${best ? `${ctx.augPlanCard(best, names)}<button class="link-btn" data-act="go" data-v="#/comp/${best.id}">Plateau et objets de ${esc(best.name)}</button>` : ""}`;
  }

  function sheetQuests() {
    const c = activeComp();
    if (!c) return `<h3>Quêtes</h3><p class="note">Choisis d'abord ta compo.</p>`;
    const g = G();
    const t = E().transition({ ...input(), stage: g.stage || "3-2", compId: c.id });
    const rows = t.prepare.map((p) => {
      const u = E().unit(p.id);
      return `<div class="card unlock"><div>${U().portrait(p.id)}</div><div class="grow"><b>${esc(u.name)}</b>${p.level ? ` <span class="badge">niv. ${p.level}+</span>` : ""}
        <div class="cond">${esc(p.cond)}</div><div class="tip">➜ ${esc(u.unlock.tip)}</div>${p.holder ? `<div class="tip">En attendant : <b>${esc(E().unit(p.holder).name)}</b></div>` : ""}
        ${p.id === "smeech" ? `<button class="link-btn" data-act="pquest" data-v="${c.id}">Voir le plateau de quête</button>` : ""}</div>
        <button class="check" data-act="unlock" data-v="${p.id}" aria-label="${esc(u.name)} débloqué">✓</button></div>`;
    }).join("");
    return `<h3>Quêtes qui bloquent ${esc(c.name)}</h3>${rows || `<p class="note">Rien ne bloque cette compo maintenant.</p>`}
      ${t.uncertain.length ? `<p class="note">Contestés (disponibles par défaut) : ${t.uncertain.map((u) => esc(E().unit(u).name)).join(", ")}.</p>` : ""}`;
  }

  function sheetBoard() {
    const c = activeComp() || E().scoreComps(input())[0].comp;
    const g = G();
    const lvl = g.level ?? E().defaultLevel(g.stage ? Number(g.stage[0]) + Number(g.stage[2]) / 10 : 4.2, c.style);
    const b = E().boardAtLevel(c, Math.max(lvl, 4), E().availability(input()));
    const threat = view.threat;
    const adv = threat ? E().placementAdvice(c, b.units, threat) : null;
    const moved = adv ? adv.moves.map((m) => m.unit) : [];
    return `<h3>Plateau · ${esc(c.name)} · niv. ${Math.max(lvl, 4)}</h3>
      ${U().board(c, b.units, { level: Math.max(lvl, 4), stars: Object.fromEntries(g.champs.map((x) => [x.id, x.stars])), temp: b.temp, highlight: moved, override: adv ? Object.fromEntries(adv.moves.map((m) => [m.unit, m.to])) : null, swaps: adv ? Object.fromEntries(adv.moves.filter((m) => m.swap).map((m) => [m.swap, m.from])) : null })}
      <div class="chips">${Object.entries(E().THREATS).map(([k, l]) => `<button class="chip sm ${threat === k ? "on" : ""}" data-act="pthreat" data-v="${k}">${esc(l)}</button>`).join("")}</div>
      ${adv ? `<div class="card" style="margin-top:8px">${adv.moves.map((m, i) => `<div class="pline"><b>${i + 1}. ${esc(E().unit(m.unit).name)}</b> → rangée ${m.to[0] + 1}, case ${m.to[1] + 1}${m.swap ? ` (échange avec ${esc(E().unit(m.swap).name)})` : ""}. <span class="dim">${esc(m.why)}</span></div>`).join("")}<div class="note">${esc(adv.note)}</div></div>` : `<p class="note">Choisis une menace pour voir quoi déplacer. Placement de base calculé par l'appli.</p>`}
      <button class="link-btn" data-act="go" data-v="#/comp/${c.id}">Fiche complète de ${esc(c.name)}</button>`;
  }

  const SHEETS = { comp: sheetComp, aug: sheetAug, quests: sheetQuests, board: sheetBoard };
  function partSheet() {
    const s = view.sheet;
    if (!s || !SHEETS[s]) return `<div data-part="sheet"></div>`;
    return `<div data-part="sheet"><div class="sheet-bg" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-modal="true"><button class="sheet-x" data-act="sheet-close" aria-label="Fermer">✕</button>${SHEETS[s]()}</div></div>`;
  }

  function viewPlay() {
    return `<div class="play">${partStatus()}${partStages()}${partState()}${partHyp()}${partResult()}${partCpad()}${partTools()}${partExtra()}${partDetails()}${partSheet()}</div>`;
  }

  // --- Actions (retourne true si gérée) -------------------------------------------------
  function mutate(fn) {
    store.pushUndo();
    fn(G());
    ctx.save();
  }
  function handle(act, el) {
    const v = el.dataset.v;
    const g = G();
    switch (act) {
      case "ptool": g.tool = v; view.showDetails = false; ctx.save(); break;
      case "pstage": mutate((g2) => { if (g2.stage !== v) { g2.stage = v; g2.stale = g2.hp != null || g2.gold != null; g2.level = null; g2.done = []; } }); break;
      case "php": mutate((g2) => { const n = Number(v); g2.hp = hpBucket(g2.hp) === hpBucket(n) ? null : n; g2.stale = false; }); break;
      case "pset": mutate((g2) => { const f = el.dataset.f; const val = f === "gold" ? Number(v) : v; g2[f] = g2[f] === val ? null : val; if (f === "gold") g2.stale = false; }); break;
      case "pdone": mutate((g2) => {
        const target = Number(el.dataset.t) || 1;
        const i = g2.champs.findIndex((c) => c.id === v);
        if (i < 0) g2.champs.push({ id: v, stars: target }); else g2.champs[i].stars = Math.max(g2.champs[i].stars, target);
        g2.done = [...new Set([...(g2.done || []), v])];
      }); break;
      case "pcraft":
        if (g.tool !== "craft") { g.tool = "craft"; view.craftSel = [v]; view.showDetails = false; ctx.save(); }
        else view.craftSel = view.craftSel.length >= 2 ? [v] : [...view.craftSel, v];
        break;
      case "pdetails": view.showDetails = !view.showDetails; break;
      case "pplay": mutate((g2) => { g2.compId = v; g2.style = null; g2.tool = "roll"; g2.done = []; }); ctx.toast("Pivot joué · ↶ pour annuler"); break;
      case "paug": mutate((g2) => { g2.augments = g2.augments.includes(v) ? g2.augments.filter((x) => x !== v) : [...g2.augments, v].slice(0, 3); }); store.ui.augCompare = []; ctx.store.saveUi(); break;
      case "pcomp": mutate((g2) => { g2.compId = v || null; g2.style = null; g2.done = []; }); view.sheet = null; break;
      case "pnew": if (confirm("Nouvelle partie : effacer compo, stage, objets, champions et déblocages ? (favoris conservés)")) { ctx.store.resetGame(); view.craftSel = []; view.sheet = null; view.showDetails = false; } break;
      case "undo": if (store.undo()) ctx.toast("Dernière saisie annulée"); break;
      case "sheet": view.sheet = v; break;
      case "sheet-close": view.sheet = null; break;
      case "pthreat": view.threat = view.threat === v ? null : v; break;
      case "pquest": view.sheet = null; ctx.setCompLevel(v, "quest"); location.hash = `#/comp/${v}`; return true;
      default: return false;
    }
    ctx.rerender();
    return true;
  }

  return { viewPlay, handle, partSheet };
}
