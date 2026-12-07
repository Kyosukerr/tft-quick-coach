// Écran « Guide » : la fiche de la compo choisie, qui avance avec la partie. Au début : choisir la
// compo. Ensuite, à chaque stage : rythme de niveaux, quoi faire ce round, plateau du niveau actuel
// (autres niveaux en un geste), objets et conseil du stage. Composants, augments et PV : facultatifs. « On me prend mes unités » ouvre le plan
// de changement de compo (garder, vendre, acheter, objets, quand).
// Les fenêtres compo, augments et plateau sont celles de l'écran Partie (play.js).
import { esc, starsTxt } from "./ui.js";
import { STYLES, PLAN_CHECKS, planVerdict } from "./engine.js";

const RESULTS = [["win", "Gagné"], ["lose", "Perdu"]];
const HP = [["bas", 25], ["moyen", 50], ["haut", 80]];
const hpBucket = (hp) => (hp == null ? null : hp <= 35 ? "bas" : hp <= 65 ? "moyen" : "haut");
const ECO_CLS = { "LEVEL UP": "up", "PUSH LEVEL 9": "up", ROLL: "roll", STABILISE: "roll", "SLOW ROLL": "slow", "SAVE GOLD": "save" };

export function makeGuide(ctx) {
  const { G, store, view, play } = ctx;
  const E = () => ctx.E();
  const U = () => ctx.U();
  const db = () => ctx.db();

  const input = () => { const g = G(); return { ...ctx.inputFromGame(), stage: g.stage || "2-1", compId: g.compId, plan: g.plan }; };
  const name = (id) => esc(E().unit(id)?.name || id);
  const units = (ids, opts = {}) => `<span class="g-units">${ids.map((id) => `<span class="g-u">${U().portrait(id, { size: "sm", ...opts })}<span>${name(id)}</span></span>`).join("")}</span>`;

  // --- En-tête : stage précédent / suivant, compo, annuler, outils -------------------------
  function partTop(gd) {
    const c = gd.comp;
    return `<div data-part="gtop" class="g-top">
      <button class="g-nav" data-act="gstage" data-v="${gd.prev || ""}" ${gd.prev ? "" : "disabled"} aria-label="Stage précédent">◂</button>
      <div class="g-stage"><b>${esc(gd.stage)}</b><span>niv. ${gd.askPlan ? "3-4" : gd.level}</span></div>
      <button class="g-nav" data-act="gstage" data-v="${gd.next || ""}" ${gd.next ? "" : "disabled"} aria-label="Stage suivant">▸</button>
      <button class="g-comp" data-act="sheet" data-v="comp" aria-label="Changer de compo">${U().portrait(c.carry.u, { size: "sm" })}<span class="grow"><span class="g-k">${gd.chosen ? "Ma compo" : "Piste"}</span><b>${esc(c.name)}</b></span></button>
      <button class="ps-icon g-fiche" data-act="go" data-v="#/fiche" aria-label="Antisèche">📋</button>
      <button class="ps-icon" data-act="undo" aria-label="Annuler la dernière saisie" ${store.undoStack.length ? "" : "disabled"}>↶</button>
    </div>`;
  }

  // --- Plan du 2-1 : 3 questions, une touche chacune, puis valider ----------------------------
  const VERDICT = {
    A: ["good", "PLAN A", "Monte niveau 4, slamme sur ton 2★ et joue pour gagner. Augment objet ou combat."],
    wait: ["warn", "ATTENDS UN ROUND", "Reste niveau 3 ce round et cherche l'amélioration. Au prochain round : tu as eu ton 2★ ou ton objet → Plan A, sinon → Plan B."],
    B: ["bad", "PLAN B", "Pas d'XP, augment économie, perds par peu sans vendre tes paires. Tu te stabilises au 3-2."],
  };
  function partPlan() {
    const checks = G().planChecks || [];
    const v = planVerdict(checks);
    const [cls, big, sub] = VERDICT[v];
    const btns = v === "wait"
      ? `<div class="f-btns"><button class="btn" data-act="gplanset" data-v="A">J'ai touché : Plan A</button><button class="btn ghost" data-act="gplanset" data-v="B">Rien : Plan B</button></div>`
      : `<button class="btn full" data-act="gplanset" data-v="${v}">C'est parti : ${big === "PLAN A" ? "Plan A" : "Plan B"}</button>`;
    return `<div data-part="gplan" class="g-now-card ${cls === "good" ? "up" : cls === "bad" ? "roll" : "save"}">
      <div class="g-title" style="margin:0">${G().stage && G().stage !== "2-1" ? "Choisis ton plan" : "Le choix du 2-1"} · coche ce que tu as</div>
      <div class="f-checks">${PLAN_CHECKS.map(([k, l]) => `<button class="f-check ${checks.includes(k) ? "on" : ""}" data-act="gcheck" data-v="${k}"><span class="f-box">${checks.includes(k) ? "✓" : ""}</span>${l}</button>`).join("")}</div>
      <div class="g-big">${big}</div><div class="g-sub">${sub}</div>${btns}
      <button class="link-btn" data-act="go" data-v="#/fiche">Voir les plans A et B ›</button></div>`;
  }
  function planPill(gd) {
    if (!gd.plan) return "";
    const s = Number(gd.stage[0]) + Number(gd.stage[2]) / 10;
    const other = gd.plan === "A" ? "B" : "A";
    return `<div class="f-pill ${gd.plan === "A" ? "good" : "bad"}"><b>Plan ${gd.plan}</b>${s <= 3.2 ? ` · ${gd.plan === "A" ? "gagne" : "stabilise au 3-2"}` : ""}${s <= 3.2 ? ` · <button class="link-btn" data-act="gplanset" data-v="${other}">Plan ${other} ?</button>` : ""}</div>`;
  }

  // --- Questions de l'étape (une touche chacune) ------------------------------------------
  function partAsk(gd) {
    const g = G();
    const rows = [];
    if (gd.ask.includes("result")) rows.push(`<div class="prow"><span class="plab">Round</span>${RESULTS.map(([k, l]) => `<button class="pseg g-${k} ${g.state === k ? "on" : ""}" data-act="gresult" data-v="${k}">${l}</button>`).join("")}</div>`);
    if (gd.ask.includes("hp")) rows.push(`<div class="prow"><span class="plab">PV</span>${HP.map(([k, v]) => `<button class="pseg ${hpBucket(g.hp) === k ? "on" : ""}" data-act="php" data-v="${v}">${k}</button>`).join("")}</div>`);
    if (gd.ask.includes("components")) {
      const comps = db().items.filter((i) => i.kind === "component" && !["Spatula", "Frying Pan"].includes(i.name));
      rows.push(`<div class="g-lab">Tes composants <span class="dim">(touche pour ajouter)</span>${g.components.length ? ` <button class="link-btn" data-act="gcomp-clear">effacer</button>` : ""}</div>
        <div class="cpad">${comps.map((i) => { const n = g.components.filter((x) => x === i.name).length; return `<button class="cbtn ${n ? "on" : ""}" data-act="gcomp" data-v="${esc(i.name)}" aria-label="${esc(i.fr || i.name)}${n ? `, ${n}` : ""}"><img src="${i.icon}" alt="">${n ? `<span class="count">${n}</span>` : ""}</button>`; }).join("")}</div>`);
    }
    if (gd.ask.includes("augment")) {
      rows.push(`<button class="g-aug" data-act="sheet" data-v="aug">${g.augments.length ? `Augments : <b>${g.augments.map(esc).join(" + ")}</b>` : "<b>Choisir mon augment</b>"} <span class="chev">›</span></button>`);
    }
    if (!rows.length) return `<div data-part="gask"></div>`;
    const open = !!view.gmore;
    return `<div data-part="gask" class="g-card g-ask"><button class="g-more" data-act="gmore" aria-expanded="${!!open}"><span>Affiner <span class="dim">(facultatif)</span> : ${esc(askLabel(gd))}</span><span class="chev">${open ? "▾" : "›"}</span></button>${open ? rows.join("") : ""}</div>`;
  }
  function askLabel(gd) {
    const g = G();
    const parts = [];
    if (gd.ask.includes("components")) parts.push(g.components.length ? `${g.components.length} composant${g.components.length > 1 ? "s" : ""}` : "composants");
    if (gd.ask.includes("augment")) parts.push(g.augments.length ? `${g.augments.length} augment${g.augments.length > 1 ? "s" : ""}` : "augment");
    if (gd.ask.includes("hp")) parts.push("PV");
    return parts.join(", ");
  }

  // --- Choix de la compo (début de partie) ----------------------------------------------
  function partPick(gd) {
    const ORDER = { S: 0, A: 1, B: 2, C: 3 };
    const top = gd.options.map((c) => c.id);
    const rest = [...db().comps].filter((c) => !top.includes(c.id)).sort((x, y) => ORDER[x.tier] - ORDER[y.tier]);
    const row = (c) => `<button class="g-opt" data-act="gplay" data-v="${c.id}">${U().portrait(c.carry.u, { size: "sm" })}<span class="grow"><b>${esc(c.name)}</b><span class="g-k">${esc(STYLES[c.style].label)} · ${esc(c.diff)}</span></span><span class="badge tier-${c.tier}">${c.tier}</span></button>`;
    return `<div data-part="gpick" class="g-card"><div class="g-title">Quelle compo tu joues ?</div>
      <div class="g-why" style="margin:0 0 4px">Choisis-la au début de la partie. Tu pourras changer (bouton compo en haut ou « On me prend mes unités »).</div>
      <button class="btn ghost full" data-act="gundecided" style="margin:4px 0 8px">Je ne sais pas encore : je joue fort et je choisis au 4-1</button>
      <div class="g-lab">Conseillées${G().components.length || G().augments.length ? " avec tes objets et augments" : " (rang TFT Academy et facilité du début)"}</div>
      ${gd.options.map(row).join("")}
      <div class="g-lab" style="margin-top:10px">Toutes les compos</div>
      ${rest.map(row).join("")}</div>`;
  }

  // --- Rythme de niveaux : où tu en es, quand rouler ----------------------------------
  function partPath(gd) {
    return `<div data-part="gpath" class="g-path" role="list">${gd.path.map((p) => `<button role="listitem" class="g-pst${p.stage === gd.stage ? " on" : ""}${p.roll ? " roll" : ""}" data-act="gstage" data-v="${p.stage}"><span>${p.stage}</span><b>${p.level}</b>${p.roll ? "<i>roll</i>" : ""}</button>`).join("")}</div>`;
  }

  // --- Plateau : niveau actuel par défaut, autres niveaux en un geste ----------------------
  function boardKey(c, k) {
    if (k === "early") return { units: E().earlyBoard(c), temp: E().earlyBoard(c).filter((id) => !c.board.includes(id)) };
    return E().boardAtLevel(c, k, E().availability(input()));
  }
  function partBoard(gd) {
    const c = gd.comp;
    const max = c.board.length >= 9 ? 9 : 8;
    const keys = ["early", ...[4, 5, 6, 7, 8, 9].filter((k) => k <= max)];
    const cur = Math.min(Math.max(gd.level, 4), max);
    const key = view.glvl != null && keys.includes(view.glvl) ? view.glvl : cur;
    const b = boardKey(c, key);
    const i = keys.indexOf(key);
    const prev = i > 0 ? boardKey(c, keys[i - 1]).units : [];
    const added = key === "early" ? [] : b.units.filter((id) => !prev.includes(id));
    const lvl = key === "early" ? 4 : key;
    return `<div data-part="gboard" class="g-card"><div class="g-title">Plateau ${key === "early" ? "d'ouverture" : `niveau ${key}`}${key === cur ? ' <span class="g-now">maintenant</span>' : ""}</div>
      <div class="lvl-tabs">${keys.map((k) => `<button class="${k === key ? "on" : ""}" data-act="glvl" data-v="${k}">${k === "early" ? "Early" : `Niv. ${k}`}</button>`).join("")}</div>
      ${U().board(c, b.units, { level: lvl, temp: b.temp, stars: Object.fromEntries(G().champs.map((x) => [x.id, x.stars])) })}
      ${added.length && prev.length ? `<div class="g-lab">Nouveau à ce niveau</div>${units(added)}` : ""}
      ${b.temp.length ? `<div class="g-why">Unités transparentes : provisoires, remplace-les dès que tu as mieux.</div>` : ""}</div>`;
  }

  // --- Objets de la compo -------------------------------------------------------------
  function partItems(gd) {
    const c = gd.comp;
    const rows = E().roles(c).filter((r) => r.items.length).map((r) => `<div class="g-role">${U().portrait(r.u, { size: "sm" })}<span class="grow"><span class="g-k">${esc(r.label)}</span><b>${name(r.u)}</b></span><span class="g-its">${r.items.map((n) => U().itemIco(n)).join("")}</span></div>`).join("");
    return `<div data-part="gitems" class="g-card"><div class="g-title">Objets</div>${rows}
      ${c.itemPrio?.length ? `<div class="g-why">À fabriquer d'abord : ${c.itemPrio.map((n) => esc(E().item(n)?.fr || n)).join(" › ")}</div>` : ""}</div>`;
  }

  // --- Conseil du guide pour ce stage -------------------------------------------------
  function partTips(gd) {
    const t = gd.comp.tips || {};
    const s = Number(gd.stage[0]);
    const tip = s <= 2 ? t.s2 : s === 3 ? t.s3 : t.s4;
    if (!tip && !t.pos) return `<div data-part="gtips"></div>`;
    return `<div data-part="gtips" class="g-card"><div class="g-title">Conseil du stage ${s}</div>${tip ? `<div class="g-tip">${esc(tip)}</div>` : ""}${t.pos && s >= 4 ? `<div class="g-why">Placement : ${esc(t.pos)}</div>` : ""}</div>`;
  }

  // --- Actions à faire maintenant ---------------------------------------------------------
  function actionBody(a) {
    const g = G();
    switch (a.kind) {
      case "comp": case "choose":
        return `<div class="g-btns">${a.comps.map((id) => `<button class="chip sm" data-act="gplay" data-v="${id}">Je joue ${esc(E().comp(id).name)}</button>`).join("")}</div>`;
      case "eco":
        return a.why ? `<div class="g-why">${esc(a.why)}</div>` : "";
      case "buy": {
        const owned = new Map(g.champs.map((c) => [c.id, c.stars]));
        return `<div class="g-sl" style="margin-top:6px">${a.targets.map((t) => `<span class="g-s${t.target > 1 ? " key" : ""}">${U().portrait(t.id, { size: "sm", stars: owned.get(t.id) || 0 })}<span class="g-sn">${name(t.id)}</span>${t.target > 1 ? `<span class="g-st">${starsTxt(t.target)}</span>` : ""}</span>`).join("")}</div>${a.stop ? `<div class="g-why">${esc(a.stop)}</div>` : ""}`;
      }
      case "craft":
        if (!a.item) return a.why ? `<div class="g-why">${esc(a.why)}</div>` : "";
        return `<div class="g-craft">${U().itemIco(a.item, "lg")}<span class="grow"><span class="dim">${a.recipe.map((x) => esc(E().item(x)?.fr || x)).join(" + ")}</span><br>sur <b>${a.on ? name(a.on) : esc(a.profile || "ton meilleur porteur")}</b>${a.for ? ` <span class="dim">puis ${name(a.for)}</span>` : ""}</span></div>${a.why ? `<div class="g-why">${esc(a.why)}</div>` : ""}`;
      case "unlock":
        return `<div class="g-craft">${U().portrait(a.unit, { size: "sm", showLock: true })}<span class="grow">${esc(a.cond)}${a.tip ? `<br><span class="dim">➜ ${esc(a.tip)}</span>` : ""}</span></div>`;
      default: return "";
    }
  }
  function partActions(gd) {
    const list = gd.actions.filter((a) => !["comp", "choose"].includes(a.kind)).map((a) => {
      const cls = a.kind === "eco" ? ` eco-${ECO_CLS[a.action] || "save"}` : "";
      return `<li class="g-act${cls}"><div class="grow"><div class="g-text">${esc(a.text)}</div>${actionBody(a)}</div></li>`;
    }).join("");
    return `<div data-part="gact" class="g-card"><div class="g-title">Ce round</div><ol class="g-list">${list}</ol></div>`;
  }

  // --- Coup d'œil : l'essentiel du round, lisible en deux secondes ------------------------
  const BIG = { "LEVEL UP": "up", "PUSH LEVEL 9": "up", ROLL: "roll", STABILISE: "roll", "SLOW ROLL": "slow", "SAVE GOLD": "save" };
  function bigWord(a, gd) {
    if (a.big) return a.big;
    if (a.action === "ROLL") return /^Monte/.test(a.text) ? `NIVEAU ${gd.level} + ROLL` : "ROLL";
    if (a.action === "LEVEL UP") return `NIVEAU ${(/niveau (\d+)/.exec(a.text) || [])[1] || gd.level + 1}`;
    if (a.action === "PUSH LEVEL 9") return "NIVEAU 9";
    if (a.action === "STABILISE") return "STABILISE";
    if (a.action === "SLOW ROLL") return "ROLL LENT";
    return "ÉCO";
  }
  const HPS = [[25, "< 35"], [50, "35-65"], [80, "> 65"]];
  const hpB = (hp) => (hp == null ? null : hp <= 35 ? 25 : hp <= 65 ? 50 : 80);
  function partNow(gd) {
    const g = G();
    const s = Number(gd.stage[0]) + Number(gd.stage[2]) / 10;
    const eco = gd.actions.find((a) => a.kind === "eco");
    const buy = gd.actions.find((a) => a.kind === "buy");
    const craft = gd.actions.find((a) => a.kind === "craft");
    const lock = gd.actions.find((a) => a.kind === "unlock");
    const owned = new Map(g.champs.map((c) => [c.id, c.stars]));
    const open = !gd.chosen && s < 4.1;
    const cell = (id, target) => `<span class="g-s big">${U().portrait(id, { stars: owned.get(id) || 0 })}<span class="g-sn">${name(id)}</span>${target > 1 ? `<span class="g-st">${starsTxt(target)}</span>` : ""}</span>`;
    const units = open
      ? `<div class="g-lab">${gd.plan === "B" && s < 3.2 ? "Garde seulement les paires de" : "Prends si tu vois"} <span class="dim">(utile à plusieurs compos)</span>${gd.plan === "B" && s < 3.2 ? "" : " et garde les paires"}</div><div class="g-sl">${gd.shop.slice(0, 5).map((e) => cell(e.id, 1)).join("")}</div>`
      : buy ? `<div class="g-lab">${buy.text === "Achète en priorité" ? "Cherche" : "Prends si tu vois"} <span class="dim">(★ sous l'unité = objectif à atteindre)</span></div><div class="g-sl">${buy.targets.map((t) => cell(t.id, t.target)).join("")}</div>` : "";
    const itemRow = (x, i) => `<div class="g-craft">${U().itemIco(x.item, "lg")}<span class="grow">Fabrique <b>${esc(E().item(x.item)?.fr || x.item)}</b>${x.on ? ` → ${name(x.on)}` : ""} <span class="dim">(${x.recipe.map((r) => esc(E().item(r)?.fr || r)).join(" + ")})</span>${x.extra ? `<br><span class="dim">${esc(x.extra)}</span>` : craft.slam && x.why && (i === 0 || !x.tank) ? `<br><span class="dim">${esc(x.why)}</span>` : craft.slam && x.tank ? `<br><span class="dim">Tank : va partout.</span>` : ""}</span></div>`;
    const item = craft ? (craft.item
      ? (craft.list || [craft]).map(itemRow).join("")
      : craft.slam || craft.text === "Garde ton composant" ? `<div class="g-craft"><span class="g-ico-ph">⚒</span><span class="grow"><b>${esc(craft.text)}</b><br><span class="dim">${esc(craft.why)}</span> <button class="link-btn" data-act="gcomps">Mes composants ›</button></span></div>` : "") : "";
    const choose = !gd.chosen && s >= 4.1 && s < 4.5
      ? `<div class="g-lab">Choisis ta compo maintenant <span class="dim">(selon tes objets et tes 2★)</span></div>${gd.options.map((c) => `<button class="g-opt" data-act="gplay" data-v="${c.id}">${U().portrait(c.carry.u, { size: "sm" })}<span class="grow"><b>${esc(c.name)}</b></span><span class="badge tier-${c.tier}">${c.tier}</span></button>`).join("")}` : "";
    const hp = s >= 3.2 ? `<div class="g-hp"><span class="g-lab">Tes PV</span>${HPS.map(([v, l]) => `<button class="pseg ${hpB(g.hp) === v ? "on" : ""}" data-act="php" data-v="${v}">${l}</button>`).join("")}</div>` : "";
    return `<div data-part="gnow" class="g-now-card ${BIG[eco.action] || "save"}">
      ${planPill(gd)}<div class="g-big">${esc(bigWord(eco, gd))}</div>
      <div class="g-sub">${esc(eco.text)}${(eco.rescue || eco.plan) && eco.why ? `<br>${eco.plan ? esc(eco.why).replace(/\. /g, ".<br>") : esc(eco.why)}` : ""}</div>
      ${hp}${choose}${choose ? "" : units}${item}
      ${lock ? `<div class="g-craft">${U().portrait(lock.unit, { size: "sm", showLock: true })}<span>Débloque <b>${name(lock.unit)}</b> : <span class="dim">${esc(lock.cond)}</span>${lock.tip && /^Garde ta/.test(lock.tip) ? `<br><b>${esc(lock.tip)}</b>` : ""}</span></div>` : ""}
    </div>`;
  }

  function partBottom(gd) {
    return `<div data-part="gbot" class="g-bottom">
      <button class="btn danger full" data-act="sheet" data-v="swap">On me prend mes unités</button>
      <div class="g-links"><button class="link-btn" data-act="sheet" data-v="board">Placement</button> · <button class="link-btn" data-act="go" data-v="#/outils">Outils</button> · <button class="link-btn" data-act="pnew">Nouvelle partie</button></div>
    </div>`;
  }

  // --- Contesté : plan de changement de compo -------------------------------------------
  function sheetSwap() {
    const gd = E().guide(input());
    const from = gd.comp;
    const p = E().swapPlan(from.id, input());
    const head = `<h3>Contesté sur ${esc(from.name)}</h3><p class="note">${esc(p.rule)}</p>`;
    if (!p.to) {
      const d = p.stay.decision;
      return `${head}<div class="g-card g-swap"><div class="g-title">Reste sur ${esc(from.name)} ce round</div>
        <ol class="g-list">${d ? `<li class="g-act"><div class="grow"><div class="g-text">${esc(d.action === "SAVE GOLD" ? "Garde ton or" : "Roule pour stabiliser")}</div><div class="g-why">${esc(d.why[0] || "")}</div></div></li>` : ""}
        ${p.tips.map((t) => `<li class="g-act"><div class="grow"><div class="g-text">${esc(t)}</div></div></li>`).join("")}
        ${p.stay.later ? `<li class="g-act"><div class="grow"><div class="g-text">Plus tard : ${esc(p.stay.later.pivot.comp.name)}</div><div class="g-why">Il te manque ${p.stay.later.missing} or pour changer.</div></div></li>` : ""}</ol></div>
        <button class="btn ghost full" data-act="sheet-close">Compris</button>`;
    }
    const items = p.items.filter((i) => i.to).slice(0, 4);
    const steps = [
      p.keep.length ? ["Garde", units(p.keep), ""] : null,
      p.sell.length ? ["Vends", units(p.sell), "Leurs objets reviennent sur ton banc."] : null,
      p.buy.length ? ["Achète, dans cet ordre", units(p.buy), `Environ ${p.cost} or d'unités.`] : null,
      p.later.length ? ["En montant de niveau", units(p.later), "Le carry et le tank finaux arrivent aux niveaux 8-9 : garde de l'or pour eux."] : null,
      items.length ? ["Redonne les objets", `<div class="g-items">${items.map((i) => `<span class="g-it">${U().itemIco(i.name)}<span><span class="dim">${esc(i.name)}</span> → <b>${name(i.to)}</b>${i.kind === "temporaire" ? ' <span class="dim">(en attendant)</span>' : ""}</span></span>`).join("")}</div>`, p.itemsHow + (p.estimated.items ? " Objets supposés : ceux de ta compo actuelle." : "")] : null,
      ["Quand", "", p.when],
      p.unlocks.length ? ["À débloquer", units(p.unlocks, { showLock: true }), ""] : null,
    ].filter(Boolean);
    return `${head}<div class="g-card g-swap"><div class="g-title">Passe à ${esc(p.to.name)} <span class="badge tier-${p.to.tier}">${p.to.tier}</span> <span class="dim">· changement ${esc(p.difficulty)}</span></div>
      <ol class="g-list">${steps.map(([t, body, why]) => `<li class="g-act"><div class="grow"><div class="g-text">${t}</div>${body}${why ? `<div class="g-why">${esc(why)}</div>` : ""}</div></li>`).join("")}</ol>
      ${p.estimated.units ? `<p class="note">Unités supposées : celles du plateau type de ${esc(from.name)}. Garde seulement celles que tu as.</p>` : ""}
      ${p.condition ? `<p class="note">${esc(p.condition)}</p>` : ""}</div>
      <button class="btn full" data-act="gswap" data-v="${p.to.id}" data-from="${from.id}">Je change pour ${esc(p.to.name)}</button>
      ${p.others.length ? `<div class="g-links">Autres options : ${p.others.map((c) => `<button class="link-btn" data-act="go" data-v="#/comp/${c.id}">${esc(c.name)}</button>`).join(" · ")}</div>` : ""}
      <button class="btn ghost full" style="margin-top:8px" data-act="sheet-close">Je reste</button>`;
  }
  function partSheet() {
    if (view.sheet !== "swap") return play.partSheet();
    return `<div data-part="sheet"><div class="sheet-bg" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-modal="true"><button class="sheet-x" data-act="sheet-close" aria-label="Fermer">✕</button>${sheetSwap()}</div></div>`;
  }

  function viewGuide() {
    const gd = E().guide(input());
    if (!gd.chosen && !G().undecided) return `<div class="play guide">${partPick(gd)}${partAsk(gd)}${partSheet()}</div>`;
    const more = view.gdetails;
    const next = gd.next ? `<button class="btn g-next" data-act="gstage" data-v="${gd.next}">Suivant : ${esc(gd.next)} ▸</button>` : `<button class="btn ghost g-next" data-act="pnew">Nouvelle partie</button>`;
    return `<div class="play guide">${partTop(gd)}${gd.askPlan ? partPlan() : partNow(gd)}
      <button class="g-more g-card" data-act="gdetails" aria-expanded="${!!more}"><span>Détails : plateau, objets, rythme, conseil</span><span class="chev">${more ? "▾" : "›"}</span></button>
      ${more ? `${partPath(gd)}${partBoard(gd)}${partItems(gd)}${partTips(gd)}${partActions(gd)}${partAsk(gd)}` : ""}
      ${partBottom(gd)}${next}${partSheet()}</div>`;
  }

  // --- Actions ---------------------------------------------------------------------------
  function mutate(fn) { store.pushUndo(); fn(G()); ctx.save(); }
  function handle(act, el) {
    const v = el.dataset.v;
    switch (act) {
      case "gstage": if (!v) return true; view.glvl = null; mutate((g) => { g.stage = v; g.state = null; g.level = null; g.done = []; g.stale = false; }); window.scrollTo(0, 0); break;
      case "gresult": mutate((g) => { g.state = g.state === v ? null : v; }); break;
      case "gcomp": mutate((g) => { g.components = [...g.components, v]; }); break;
      case "gmore": view.gmore = !view.gmore; break;
      case "gcheck": mutate((g) => { const c = g.planChecks || []; g.planChecks = c.includes(v) ? c.filter((x) => x !== v) : [...c, v]; }); break;
      case "gplanset": mutate((g) => { g.plan = v; }); store.ui.ficheTab = null; store.saveUi(); if (location.hash === "#/fiche") { location.hash = "#/play"; return true; } window.scrollTo(0, 0); ctx.toast(`Plan ${v} · ↶ pour annuler`); break;
      case "gdetails": view.gdetails = !view.gdetails; break;
      case "gcomps": view.gdetails = true; view.gmore = true; break;
      case "gundecided": mutate((g) => { g.undecided = true; g.compId = null; }); window.scrollTo(0, 0); break;
      case "glvl": view.glvl = v === "early" ? "early" : Number(v); break;
      case "gcomp-clear": mutate((g) => { g.components = []; }); break;
      case "gplay": {
        const reroll = E().comp(v).style.startsWith("reroll");
        view.glvl = null; window.scrollTo(0, 0);
        mutate((g) => { g.compId = v; g.style = null; g.done = []; if (reroll) g.plan = null; });
        ctx.toast(reroll ? `${E().comp(v).name} · reroll : son rythme remplace le plan A/B` : `${E().comp(v).name} est ta compo · ↶ pour annuler`);
        break;
      }
      case "gswap": mutate((g) => { g.contested = [...new Set([...(g.contested || []), el.dataset.from])]; g.compId = v; g.style = null; g.done = []; }); view.sheet = null; ctx.toast(`Tu joues ${E().comp(v).name} · ↶ pour annuler`); break;
      default: return play.handle(act, el);
    }
    ctx.rerender();
    return true;
  }

  return { viewGuide, handle };
}
