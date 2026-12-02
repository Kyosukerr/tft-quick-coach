// Écran « Guide » : la partie étape par étape. À chaque stage, une ou deux questions en une
// touche, puis la liste des actions à faire maintenant. « On me prend mes unités » ouvre le plan
// de changement de compo (garder, vendre, acheter, objets, quand).
// Les fenêtres compo, augments et plateau sont celles de l'écran Partie (play.js).
import { esc, starsTxt } from "./ui.js";

const RESULTS = [["win", "Gagné"], ["lose", "Perdu"]];
const HP = [["bas", 25], ["moyen", 50], ["haut", 80]];
const hpBucket = (hp) => (hp == null ? null : hp <= 35 ? "bas" : hp <= 65 ? "moyen" : "haut");
const ECO_CLS = { "LEVEL UP": "up", "PUSH LEVEL 9": "up", ROLL: "roll", STABILISE: "roll", "SLOW ROLL": "slow", "SAVE GOLD": "save" };

export function makeGuide(ctx) {
  const { G, store, view, play } = ctx;
  const E = () => ctx.E();
  const U = () => ctx.U();
  const db = () => ctx.db();

  const input = () => { const g = G(); return { ...ctx.inputFromGame(), stage: g.stage || "2-1", compId: g.compId }; };
  const name = (id) => esc(E().unit(id)?.name || id);
  const units = (ids, opts = {}) => `<span class="g-units">${ids.map((id) => `<span class="g-u">${U().portrait(id, { size: "sm", ...opts })}<span>${name(id)}</span></span>`).join("")}</span>`;
  const doneKey = (stage, i) => `${stage}:${i}`;

  // --- En-tête : stage précédent / suivant, compo, annuler, outils -------------------------
  function partTop(gd) {
    const c = gd.comp;
    return `<div data-part="gtop" class="g-top">
      <button class="g-nav" data-act="gstage" data-v="${gd.prev || ""}" ${gd.prev ? "" : "disabled"} aria-label="Stage précédent">◂</button>
      <div class="g-stage"><b>${esc(gd.stage)}</b><span>niv. ${gd.level}</span></div>
      <button class="g-nav" data-act="gstage" data-v="${gd.next || ""}" ${gd.next ? "" : "disabled"} aria-label="Stage suivant">▸</button>
      <button class="g-comp" data-act="sheet" data-v="comp" aria-label="Changer de compo">${U().portrait(c.carry.u, { size: "sm" })}<span class="grow"><span class="g-k">${gd.chosen ? "Ma compo" : "Conseillée"}</span><b>${esc(c.name)}</b></span></button>
      <button class="ps-icon" data-act="undo" aria-label="Annuler la dernière saisie" ${store.undoStack.length ? "" : "disabled"}>↶</button>
    </div>`;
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
    return `<div data-part="gask" class="g-card g-ask">${rows.join("")}</div>`;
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
        return `<div class="g-buy">${a.targets.map((t) => { const have = owned.get(t.id) || 0; const ok = have >= t.target; return `<div class="g-tgt">${U().portrait(t.id, { size: "sm", stars: have })}<span class="grow"><b>${name(t.id)}</b> <span class="dim">${t.target > 1 ? `→ ${starsTxt(t.target)}` : "1re copie"}</span></span><button class="done-btn ${ok ? "on" : ""}" data-act="ghave" data-v="${t.id}" data-t="${t.target}">${ok ? "✓ fait" : "fait"}</button></div>`; }).join("")}</div>${a.stop ? `<div class="g-why">${esc(a.stop)}</div>` : ""}`;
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
    const done = new Set(G().gdone || []);
    const list = gd.actions.map((a, i) => {
      const k = doneKey(gd.stage, i);
      const on = done.has(k);
      const cls = a.kind === "eco" ? ` eco-${ECO_CLS[a.action] || "save"}` : "";
      return `<li class="g-act${on ? " done" : ""}${cls}"><button class="g-check ${on ? "on" : ""}" data-act="gdone" data-v="${k}" aria-label="Fait : ${esc(a.text)}">${on ? "✓" : ""}</button>
        <div class="grow"><div class="g-text">${esc(a.text)}</div>${actionBody(a)}</div></li>`;
    }).join("");
    return `<div data-part="gact" class="g-card"><div class="g-title">À faire maintenant</div><ol class="g-list">${list}</ol></div>`;
  }

  function partBottom(gd) {
    return `<div data-part="gbot" class="g-bottom">
      <button class="btn danger full" data-act="sheet" data-v="swap">On me prend mes unités</button>
      ${gd.next ? `<button class="btn full" data-act="gstage" data-v="${gd.next}">Suivant : ${esc(gd.next)} ▸</button>` : `<button class="btn ghost full" data-act="pnew">Nouvelle partie</button>`}
      <div class="g-links"><button class="link-btn" data-act="sheet" data-v="board">Plateau et placement</button> · <button class="link-btn" data-act="go" data-v="#/outils">Outils</button> · <button class="link-btn" data-act="pnew">Nouvelle partie</button></div>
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
    return `<div class="play guide">${partTop(gd)}${partAsk(gd)}${partActions(gd)}${partBottom(gd)}${partSheet()}</div>`;
  }

  // --- Actions ---------------------------------------------------------------------------
  function mutate(fn) { store.pushUndo(); fn(G()); ctx.save(); }
  function handle(act, el) {
    const v = el.dataset.v;
    switch (act) {
      case "gstage": if (!v) return true; mutate((g) => { g.stage = v; g.state = null; g.level = null; g.done = []; g.stale = false; }); window.scrollTo(0, 0); break;
      case "gresult": mutate((g) => { g.state = g.state === v ? null : v; }); break;
      case "gcomp": mutate((g) => { g.components = [...g.components, v]; }); break;
      case "gcomp-clear": mutate((g) => { g.components = []; }); break;
      case "gdone": mutate((g) => { const s = new Set(g.gdone || []); if (s.has(v)) s.delete(v); else s.add(v); g.gdone = [...s]; }); break;
      case "ghave": mutate((g) => {
        const target = Number(el.dataset.t) || 1;
        const i = g.champs.findIndex((c) => c.id === v);
        if (i < 0) g.champs.push({ id: v, stars: target });
        else g.champs[i].stars = g.champs[i].stars >= target ? Math.max(1, target - 1) : target;
      }); break;
      case "gplay": mutate((g) => { g.compId = v; g.style = null; g.done = []; }); ctx.toast(`${E().comp(v).name} est ta compo · ↶ pour annuler`); break;
      case "gswap": mutate((g) => { g.contested = [...new Set([...(g.contested || []), el.dataset.from])]; g.compId = v; g.style = null; g.done = []; }); view.sheet = null; ctx.toast(`Tu joues ${E().comp(v).name} · ↶ pour annuler`); break;
      default: return play.handle(act, el);
    }
    ctx.rerender();
    return true;
  }

  return { viewGuide, handle };
}
